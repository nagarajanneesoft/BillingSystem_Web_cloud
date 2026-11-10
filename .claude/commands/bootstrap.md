---
description: Set up a fresh checkout — install deps, create .env, verify MySQL, run tests
allowed-tools: Bash(npm install*), Bash(npm run *), Bash(npm test), Bash(node *), Read, Write
---

Bootstrap this project on a new machine.

1. Check `node -v` is 20 or newer.
2. Run `npm install`.
3. If `.env` does not exist, tell the user to copy `.env.example` to `.env` and fill in MySQL credentials
   (the protect-files hook prevents you writing `.env` yourself — that's intended).
4. Verify MySQL is reachable: `node -r dotenv/config -e "require('mysql2/promise').createConnection({host:process.env.MYSQL_HOST,port:+process.env.MYSQL_PORT,user:process.env.MYSQL_USER,password:process.env.MYSQL_PASSWORD}).then(c=>{console.log('MySQL OK');return c.end()}).catch(e=>{console.error(e.message);process.exit(1)})"`.
   If it fails, help the user start MySQL or fix credentials before continuing.
5. Run `npm run typecheck` and `npm test`.
6. Tell the user to start the app with `npm run dev` and sign in with `admin / admin123` (then change it).
