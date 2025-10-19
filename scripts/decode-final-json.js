// scripts/decode-final-json.js
// Usage: node scripts/decode-final-json.js
// Exits with code 0 on success, 1 on failure. Writes final.json when valid.
// Produces diagnostics files on error: final.json.decode_error.txt, raw_final_json.b64, decoded_final.json

const fs = require('fs');

function writeDebug(name, content) {
  try {
    fs.writeFileSync(name, content, 'utf8');
  } catch (e) {
    console.error(`Failed to write debug file ${name}:`, e.message);
  }
}

const b64 = process.env.FINAL_JSON_B64;

if (!b64 || b64.trim() === '') {
  console.error('Error: FINAL_JSON_B64 is empty or not provided.');
  process.exit(1);
}

// Save raw base64 for debugging (artifact)
writeDebug('raw_final_json.b64', b64);

let decoded;
try {
  decoded = Buffer.from(b64, 'base64').toString('utf8');
} catch (e) {
  console.error('Error: Failed to base64-decode FINAL_JSON_B64:', e.message);
  writeDebug('final.json.decode_error.txt', `Base64 decode error: ${e.message}\n\n`);
  process.exit(1);
}

// Save decoded result for debugging (artifact)
writeDebug('decoded_final.json', decoded);

// Quick sanity: non-empty after decode
if (!decoded || decoded.trim() === '') {
  console.error('Error: Decoded final.json is empty.');
  process.exit(1);
}

// Try parse and provide useful diagnostics on failure
try {
  JSON.parse(decoded);
} catch (parseError) {
  console.error('Error: Failed to parse JSON after decoding.');
  console.error('Parse error:', parseError.message);

  // Save detailed debug file
  const sanitizedSnippet = decoded.substring(0, 2000);
  const rawSnippet = b64.substring(0, 2000);
  const debugText =
    `Parse Error: ${parseError.message}\n\n` +
    `--- Raw base64 (first 2000 chars) ---\n${rawSnippet}\n\n` +
    `--- Decoded JSON (first 2000 chars) ---\n${sanitizedSnippet}\n\n`;

  writeDebug('final.json.decode_error.txt', debugText);

  console.error('Wrote final.json.decode_error.txt and decoded_final.json for debugging.');
  process.exit(1);
}

// If ok, write final.json for downstream steps
try {
  fs.writeFileSync('final.json', decoded, 'utf8');
  console.log('final.json written and valid JSON. Proceeding.');
  process.exit(0);
} catch (e) {
  console.error('Error: Failed to write final.json:', e.message);
  process.exit(1);
}