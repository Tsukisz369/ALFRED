import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = async path => readFile(new URL(path, import.meta.url), "utf8");
const [library, libraryItem, drive, callback, page, app] = await Promise.all([
  read("../functions/api/library.js"),
  read("../functions/api/library/[id].js"),
  read("../functions/api/drive.js"),
  read("../functions/api/drive/callback.js"),
  read("../public/biblioteca.html"),
  read("../public/index.html")
]);

test("arquivos próprios são guardados sob prefixo individual e consultados pelo dono", () => {
  assert.match(library, /"users\/" \+ userId \+ "\/" \+ id/);
  assert.match(library, /WHERE id=\? AND user_id=\?/);
  assert.match(libraryItem, /WHERE id=\? AND user_id=\?/);
  assert.match(library, /customMetadata: \{ owner: user\.id, fileId: id \}/);
});

test("download R2 é autenticado e não expõe o conteúdo em cache público", () => {
  assert.match(libraryItem, /getUser\(request, env\)/);
  assert.match(libraryItem, /Cache-Control.*private, no-store/);
  assert.match(libraryItem, /Content-Disposition/);
  assert.match(libraryItem, /X-Content-Type-Options/);
});

test("leitura de arquivos próprios limita tamanho e restringe tipos textuais", () => {
  assert.match(libraryItem, /READ_LIMIT_BYTES = 100 \* 1024/);
  assert.match(libraryItem, /isReadableMime\(row\.mime\)/);
  assert.match(libraryItem, /object\.arrayBuffer\(\)/);
  assert.match(libraryItem, /String\.fromCharCode\(0\)/);
});

test("a Biblioteca permite abrir arquivos legíveis do R2 e do Drive no chat", () => {
  assert.match(page, /useLibraryFile/);
  assert.match(page, /useDriveFile/);
  assert.match(page, /\/api\/library\/.*action=read/);
  assert.match(page, /\/api\/drive\?action=read/);
  assert.match(page, /alfred_biblioteca_context/);
  assert.match(app, /sessionStorage\.getItem\("alfred_biblioteca_context"\)/);
  assert.match(app, /carregarContextoBibliotecaNoChat\(\)/);
  assert.match(app, /redimensionarTextarea\(\)/);
});

test("o chat recebe o documento para revisão, sem envio automático", () => {
  assert.match(app, /Arquivo preparado no campo de mensagem/);
  assert.match(app, /input\.value =/);
  assert.doesNotMatch(app, /carregarContextoBibliotecaNoChat\(\);\s*enviarMensagem/);
});

test("o Google Drive usa upload resumível e percorre páginas da pasta", () => {
  assert.match(drive, /uploadType=resumable/);
  assert.match(drive, /X-Upload-Content-Length/);
  assert.match(drive, /timeoutMs:120000/);
  assert.match(drive, /nextPageToken/);
  assert.match(drive, /pageToken/);
});

test("downloads nativos do Google Docs e Sheets usam os formatos de exportação", () => {
  assert.match(drive, /application\/pdf/);
  assert.match(drive, /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/);
  assert.match(drive, /\/export\?mimeType=/);
});

test("reconectar o Drive reutiliza a pasta Alfred Biblioteca existente", () => {
  assert.match(callback, /findOrCreateFolder/);
  assert.match(callback, /name = 'Alfred Biblioteca'/);
  assert.match(callback, /found\.files\?\.\[0\]/);
});
