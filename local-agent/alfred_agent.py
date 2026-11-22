#!/usr/bin/env python3
"""Agente local opcional do Alfred. Executa apenas dentro de uma pasta escolhida."""
import argparse
import json
import os
import secrets
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs

ORIGINS={"https://alfred-2m6.pages.dev","http://localhost:8788"}
MAX_BODY=64*1024

def inside(root, relative):
    target=(root/relative).resolve()
    if target!=root and root not in target.parents:
        raise ValueError("Caminho fora da pasta de trabalho.")
    return target

class Handler(BaseHTTPRequestHandler):
    server_version="AlfredLocalAgent/1.0"
    def cors(self):
        origin=self.headers.get("Origin","")
        if origin in ORIGINS:
            self.send_header("Access-Control-Allow-Origin",origin)
            self.send_header("Vary","Origin")
            self.send_header("Access-Control-Allow-Methods","GET,POST,OPTIONS")
            self.send_header("Access-Control-Allow-Headers","Content-Type,X-Alfred-Pairing")
            if self.headers.get("Access-Control-Request-Private-Network") == "true":
                self.send_header("Access-Control-Allow-Private-Network","true")
    def send_json(self,status,data):
        raw=json.dumps(data,ensure_ascii=False).encode()
        self.send_response(status);self.send_header("Content-Type","application/json; charset=utf-8")
        self.send_header("Content-Length",str(len(raw)));self.cors();self.end_headers();self.wfile.write(raw)
    def do_OPTIONS(self):
        self.send_response(204);self.cors();self.end_headers()
    def read_json(self):
        n=int(self.headers.get("Content-Length","0"))
        if n<1 or n>MAX_BODY: raise ValueError("Pedido vazio ou grande demais.")
        return json.loads(self.rfile.read(n))
    def authorized(self):
        return secrets.compare_digest(self.headers.get("X-Alfred-Pairing",""),self.server.pairing)
    def do_GET(self):
        u=urlparse(self.path)
        if u.path=="/health":
            return self.send_json(200,{"ok":True,"agent":"Alfred Local","workspace":str(self.server.root)})
        if u.path=="/files":
            if not self.authorized(): return self.send_json(401,{"error":"Agente não pareado."})
            rel=parse_qs(u.query).get("path",[""])[0]
            try:
                folder=inside(self.server.root,rel)
                if not folder.is_dir(): return self.send_json(400,{"error":"Pasta inválida."})
                items=[]
                for p in sorted(folder.iterdir(),key=lambda x:x.name.lower())[:200]:
                    items.append({"name":p.name,"directory":p.is_dir(),"size":p.stat().st_size if p.is_file() else None})
                return self.send_json(200,{"path":rel,"items":items})
            except Exception as e:return self.send_json(400,{"error":str(e)})
        return self.send_json(404,{"error":"Rota não encontrada."})
    def do_POST(self):
        u=urlparse(self.path)
        if u.path not in ("/execute","/read","/write"):return self.send_json(404,{"error":"Rota não encontrada."})
        if not self.authorized():return self.send_json(401,{"error":"Agente não pareado."})
        try: data=self.read_json()
        except Exception as e:return self.send_json(400,{"error":str(e)})
        if u.path=="/read":
            try:
                p=inside(self.server.root,str(data.get("path","")))
                if not p.is_file() or p.stat().st_size>2_000_000:return self.send_json(400,{"error":"Arquivo inválido ou maior que 2 MB."})
                return self.send_json(200,{"content":p.read_text(encoding="utf-8",errors="replace")})
            except Exception as e:return self.send_json(400,{"error":str(e)})
        if u.path=="/write":
            try:
                p=inside(self.server.root,str(data.get("path","")))
                content=data.get("content")
                if not isinstance(content,str) or len(content)>1_000_000:return self.send_json(400,{"error":"Conteúdo inválido ou maior que 1 MB."})
                print("\nALFRED solicita gravar:",p.relative_to(self.server.root))
                if input("Autorizar gravação? [s/N] ").strip().lower()!="s":return self.send_json(403,{"error":"Ação recusada no computador."})
                p.parent.mkdir(parents=True,exist_ok=True);p.write_text(content,encoding="utf-8")
                return self.send_json(200,{"ok":True,"path":str(p.relative_to(self.server.root))})
            except Exception as e:return self.send_json(400,{"error":str(e)})
        command=data.get("command")
        if not isinstance(command,list) or not command or len(command)>40 or any(not isinstance(x,str) or len(x)>2000 for x in command):
            return self.send_json(400,{"error":"Envie uma lista de argumentos válida."})
        executable=Path(command[0]).name.lower()
        allowed={"python","python.exe","py","py.exe","node","node.exe","npm","npm.cmd","git","git.exe","pytest"}
        if executable not in allowed:return self.send_json(403,{"error":"Executável não permitido por este agente."})
        cwd=str(inside(self.server.root,str(data.get("cwd","."))))
        print("\nALFRED solicita executar:", " ".join(command))
        print("Diretório:",cwd)
        if input("Autorizar esta execução no computador? [s/N] ").strip().lower()!="s":
            return self.send_json(403,{"error":"Execução recusada no computador."})
        try:
            result=subprocess.run(command,cwd=cwd,capture_output=True,text=True,timeout=120,shell=False)
            return self.send_json(200,{"ok":result.returncode==0,"returncode":result.returncode,"stdout":result.stdout[-12000:],"stderr":result.stderr[-12000:]})
        except subprocess.TimeoutExpired:return self.send_json(408,{"error":"Tempo limite de 120 segundos excedido."})
        except Exception as e:return self.send_json(500,{"error":str(e)})
    def log_message(self,fmt,*args):print("[Alfred Local]",fmt%args)

def main():
    parser=argparse.ArgumentParser(description="Agente local do Alfred")
    parser.add_argument("--workspace",default=str(Path.home()/"Alfred-Workspace"))
    parser.add_argument("--port",type=int,default=8765)
    args=parser.parse_args()
    root=Path(args.workspace).expanduser().resolve();root.mkdir(parents=True,exist_ok=True)
    server=ThreadingHTTPServer(("127.0.0.1",args.port),Handler)
    server.root=root;server.pairing=secrets.token_urlsafe(24)
    print("\nALFRED LOCAL iniciado.")
    print("Pasta de trabalho:",root)
    print("Endereço: http://127.0.0.1:"+str(args.port))
    print("Código de pareamento (não compartilhe):",server.pairing)
    print("Cada gravação e execução exige autorização no terminal.")
    try:server.serve_forever()
    except KeyboardInterrupt:print("\nEncerrando agente…")
    finally:server.server_close()

if __name__=="__main__":main()
