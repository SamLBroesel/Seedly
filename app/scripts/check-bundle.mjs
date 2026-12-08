// Bricht den Build ab, wenn das Bundle offensichtliche Geheimnisse enthält (P05).
// Öffentliche Client-ID und referrer-beschränkter Picker-Key sind erlaubt.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const forbidden = [
  /client_secret/i,
  /GOCSPX-/, // Präfix von Google-OAuth-Client-Secrets
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /ya29\.[0-9A-Za-z_-]{20,}/, // Google-Access-Token
  /1\/\/[0-9A-Za-z_-]{30,}/, // Google-Refresh-Token
];

function listFiles(directory) {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });
}

const findings = listFiles('dist')
  .filter((file) => /\.(js|html|css|json|webmanifest|map)$/.test(file))
  .flatMap((file) => {
    const content = readFileSync(file, 'utf8');
    return forbidden.filter((pattern) => pattern.test(content)).map((p) => `${file}: ${p}`);
  });

if (findings.length > 0) {
  console.error('Mögliche Geheimnisse im Bundle gefunden:\n' + findings.join('\n'));
  process.exit(1);
}
console.log('Bundle-Prüfung: keine Geheimnisse gefunden.');
