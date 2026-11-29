// Prints the one-time Daybook pairing link from %APPDATA%\task-hub\sync.json. Open it on the phone (it contains the sync secret:
// don't paste it into chats, emails or other apps). Usage: node tools/pair-link.js [--qr out.png] (QR needs `npx qrcode`).
const fs = require('fs'), path = require('path');
const c = JSON.parse(fs.readFileSync(path.join(process.env.APPDATA, 'task-hub', 'sync.json'), 'utf8'));
console.log('https://daybook-eight-navy.vercel.app/#pair=' + c.token + '@' + c.url);
