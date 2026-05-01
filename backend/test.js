const express = require('express');
const app = express();

app.get('/', (req, res) => {
    res.send('Working');
});

app.listen(5000, () => {
    console.log('Server running');
});
const express = require('express');
const app = express();

app.get('/', (req, res) => {
    res.send('Working');
});

//  YE IMPORTANT API
app.get('/data', (req, res) => {
    res.json({
        message: "Backend se data aa gaya",
        name: "Usman"
    });
});

app.listen(5000, () => {
    console.log('Server running');
});
app.get('/appointments', (req, res) => {
    res.json([
        { doctor: "Dr. Ali", time: "10 AM" },
        { doctor: "Dr. Sara", time: "2 PM" }
    ]);
});