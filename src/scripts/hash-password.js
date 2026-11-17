import { hashPassword } from '../security.js';

let input = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) {
  input += chunk;
  if (input.length > 1026) break;
}
const password = input.replace(/\r?\n$/, '');
if (password.length < 12 || password.length > 1024) {
  console.error('Передайте в stdin пароль длиной от 12 до 1024 символов.');
  process.exitCode = 1;
} else {
  console.log(await hashPassword(password));
}
