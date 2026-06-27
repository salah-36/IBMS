# IBMS Web GitHub Folder

This folder contains only the web project needed for GitHub:

- `apps/web` - React + TypeScript frontend
- `apps/api` - Node.js + Express + TypeScript backend
- `apps/api/prisma` - database schema, migrations, and seeds
- `.github/workflows` - CI/deployment workflow files
- `scripts` - production/test/db scripts used by `package.json`
- root package, Docker, and environment example files

Private/runtime files are intentionally excluded:

- `.env`, `.env.local`, `.env.production`
- `node_modules`
- `dist`, build caches, logs, local database/storage folders
- local Windows desktop/system launchers

## First local setup after cloning

```powershell
npm install
Copy-Item .env.example .env
npm run db:migrate
npm run db:seed
npm run dev
```

## Push to GitHub

```powershell
cd "C:\Users\salah\OneDrive\Bureau\IBMS-Web-GitHub"
git init
git add .
git commit -m "Initial IBMS web platform"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPOSITORY.git
git push -u origin main
```
