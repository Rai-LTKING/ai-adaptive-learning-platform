const input = require('fs').readFileSync(0, 'utf8');
const line = input.split('\n')[0].replace(/\r$/, '');
const cleaned = line.toLowerCase().replace(/[^a-z0-9]/g, '');
const reversed = [...cleaned].reverse().join('');
console.log(cleaned === reversed ? 'YES' : 'NO');
