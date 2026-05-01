const express = require("express");
const mysql = require("mysql2");
require("dotenv").config();

const app = express();
app.use(express.json());

const db = mysql.createConnection({
  host: "localhost",
  user: "root",
  password: "",
  database: "health_system"
});

db.connect(err => {
  if (err) {
    console.log("Database error:", err);
  } else {
    console.log("Database connected!");
  }
});

app.get("/", (req, res) => {
  res.send("Server running...");
});

app.listen(5000, () => {
  console.log("Server running on port 5000");
});
const authRoutes = require('./routes/authRoutes');
// ... after app initialization
app.use('/api/auth', authRoutes);
const appointmentRoutes = require('./routes/appointmentRoutes');

// After auth middleware setup, but before using routes
app.use('/api/appointments', appointmentRoutes);
const authenticate = (req, res, next) => {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'No token' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (err) {
        res.status(403).json({ error: 'Invalid token' });
    }
};
app.use('/api', authenticate); // apply to all routes that need auth
const recordRoutes = require('./routes/recordRoutes');

// After authentication middleware (that sets req.user)
app.use('/api/records', recordRoutes);
const doctorRoutes = require('./routes/doctorRoutes');

// Mount routes (after authentication middleware that sets req.user)
app.use('/api/doctors', doctorRoutes);
const adminRoutes = require('./routes/adminRoutes');

// Apply authentication middleware first (e.g., verifyToken from auth)
// Then mount admin routes (they have their own requireAdmin check)
app.use('/api/admin', adminRoutes);
app.get('/appointments', (req, res) => {
    res.json([
        { doctor: "Dr. Ali", time: "10 AM" },
        { doctor: "Dr. Sara", time: "2 PM" }
    ]);
});