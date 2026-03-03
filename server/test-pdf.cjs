const pdf = require('pdf-parse');
const fs = require('fs');

async function extractPDFText() {
    const buffer = fs.readFileSync('uploads/1772183198628-462904176.pdf');
    const data = await pdf(buffer);
    console.log('Text extracted:', data.text.substring(0, 100));
}

extractPDFText().catch(console.error);
