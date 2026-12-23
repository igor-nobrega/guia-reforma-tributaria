# Ambiente no Windows 11

Use o PowerShell. Tenha pelo menos 50 GB livres em C: (estimativa para ZIPs, Parquet e temporários).

## 1. Programas
```powershell
winget install -e --id Git.Git
winget install -e --id Microsoft.VisualStudioCode
winget install -e --id GitHub.cli
winget install -e --id astral-sh.uv
winget install -e --id OpenJS.NodeJS.LTS
```
Feche e abra o PowerShell. Depois:
```powershell
uv python install 3.12
git --version; gh --version; uv --version; node --version
```
Não é preciso Anaconda, Docker nem banco de dados.

## 2. Pastas
```powershell
mkdir C:\projetos\do_claude, C:\projetos\2027_ReformaTributaria, C:\dev\venvs, C:\projetos\DadosBrutos -Force
```
Os dados ficam em `C:\projetos\DadosBrutos`, e o ambiente Python em `C:\dev\venvs`: nada pesado dentro do projeto.

## 3. Extrair o pacote
```powershell
Expand-Archive C:\projetos\do_claude\guia-reforma-planejamento.zip C:\projetos\2027_ReformaTributaria -Force
cd C:\projetos\2027_ReformaTributaria
```

## 4. VS Code
```powershell
uv venv C:\dev\venvs\reforma --python 3.12
code --install-extension ms-python.python
code --install-extension charliermarsh.ruff
mkdir .vscode -Force
@'
{
  "python.defaultInterpreterPath": "C:\\dev\\venvs\\reforma\\Scripts\\python.exe",
  "python.terminal.activateEnvironment": false,
  "terminal.integrated.env.windows": {
    "UV_PROJECT_ENVIRONMENT": "C:\\dev\\venvs\\reforma",
    "PYTHONDONTWRITEBYTECODE": "1",
    "RT_DADOS": "C:\\projetos\\DadosBrutos"
  },
  "files.watcherExclude": { "**/site/dados/**": true },
  "search.exclude": { "**/site/dados/**": true }
}
'@ | Set-Content .vscode\settings.json -Encoding utf8
code .
```
Se aparecer "Python Environments: Failed to initialize environment managers", acrescente `"python.useEnvironmentsExtension": false,` ao `settings.json` e recarregue a janela.

## 5. Git e GitHub
```powershell
git config --global user.name "Igor Nobrega"
git config --global user.email "SEU_EMAIL_DO_GITHUB"
gh auth login

git init -b main
git add .gitignore .gitattributes README.md docs .vscode
git commit -m "chore: estrutura inicial e planejamento"

$env:PYTHONDONTWRITEBYTECODE = "1"
uv run --no-project --python 3.12 python -m unittest discover -s tests -v
git add scripts tests
git commit -m "feat(dados): script de download com testes"

gh repo create igor-nobrega/guia-reforma-tributaria --public --source . --remote origin --push
```
O repositório é público para usar o GitHub Pages no plano gratuito.

## 6. Baixar os dados
```powershell
uv run --no-project --python 3.12 python scripts\baixar_dados.py --listar
uv run --no-project --python 3.12 python scripts\baixar_dados.py
```
Se cair, rode de novo: ele retoma. Depois preencha a competência e a data em `docs\FONTES_DE_DADOS.md` e:
```powershell
git add docs/FONTES_DE_DADOS.md
git commit -m "docs: registra competência baixada"
git push
```
