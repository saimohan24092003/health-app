const { analyzeReport } = require('./gemini.cjs');
const path = require('path');

async function test() {
    const filePath = path.join(__dirname, 'uploads', '1772183198628-462904176.pdf');
    console.log('Testing file:', filePath);
    try {
        const result = await analyzeReport(filePath);
        console.log(JSON.stringify(result, null, 2));
    } catch (err) {
        console.error('Error:', err.message);
    }
}

test();
