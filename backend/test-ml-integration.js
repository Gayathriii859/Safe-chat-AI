// Test script to verify ML integration
const { execSync } = require('child_process');
const path = require('path');

try {
  console.log('Testing ML predict CLI...');
  const mlScriptPath = path.join(__dirname, 'ml', 'predict_cli.py');
  console.log('Script path:', mlScriptPath);
  
  const text = 'this is really bad';
  const cmd = `python "${mlScriptPath}" "${text}"`;
  console.log('Running command:', cmd);
  
  const output = execSync(cmd, {
    timeout: 5000,
    encoding: 'utf-8',
    maxBuffer: 1024 * 1024,
  }).trim();
  
  console.log('Output:', output);
  const prediction = JSON.parse(output);
  console.log('Parsed prediction:', prediction);
  console.log('✅ ML integration test passed!');
} catch (err) {
  console.error('❌ ML integration test failed:');
  console.error(err.message);
}
