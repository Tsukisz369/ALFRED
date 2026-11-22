# Alfred Local Agent

Agente opcional para permitir que o Alfred trabalhe em uma pasta local do computador.

## Iniciar no Windows

1. Instale Python 3.11 ou superior.
2. Abra o PowerShell nesta pasta.
3. Execute: `python alfred_agent.py`
4. O agente criará `%USERPROFILE%\Alfred-Workspace` e mostrará um código de pareamento.
5. Mantenha o terminal aberto enquanto usar o agente.

O serviço escuta somente em `127.0.0.1`. Ao usar **Executar no computador** em um bloco Python/JavaScript no Alfred, informe o código de pareamento mostrado no terminal. Cada comando é apresentado no terminal e exige confirmação digitando `s`. As rotas de leitura e gravação de arquivos restringem os caminhos à pasta de trabalho. Já os processos Python/Node são executados com as permissões da sua conta do Windows; a pasta de trabalho é o diretório inicial, não um isolamento imposto pelo sistema operacional. Cada execução exige sua confirmação no terminal.

## Limitações

- Este primeiro agente é uma base técnica; ainda não está integrado à interface do Alfred.
- O navegador precisa parear o agente e enviar o código de autorização em cada chamada.
- A lista de programas permitidos é intencionalmente curta.
- Não exponha a porta do agente à rede.
