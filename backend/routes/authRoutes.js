/**
 * HealthCare+ Authentication Routes
 * Handles user registration and login
 */

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'your_super_secret_key_change_this';

// Helper to generate JWT token
function generateToken(userId, role) {
    return jwt.sign({ id: userId, role }, JWT_SECRET, { expiresIn: '7d' });
}

/**
 * POST /api/auth/register
 * Register a new user (patient, doctor, or admin)
 */
router.post('/register', async (req, res) => {
    const { 
        name, email, password, role, phone, date_of_birth, 
        blood_group, address, specialty, consultation_fee, available_days 
    } = req.body;
    
    // Validation
    if (!name || !email || !password || !role) {
        return res.status(400).json({ error: 'Name, email, password and role are required' });
    }
    if (!['patient', 'doctor', 'admin'].includes(role)) {
        return res.status(400).json({ error: 'Invalid role. Must be patient, doctor, or admin' });
    }
    if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    
    try {
        // Check if user already exists
        const existingUser = await db.queryOne('SELECT id FROM users WHERE email = ?', [email]);
        if (existingUser) {
            return res.status(409).json({ error: 'Email already registered' });
        }
        
        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);
        
        // Insert user
        const result = await db.query(
            `INSERT INTO users (name, email, password, role, phone, date_of_birth, blood_group, address, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
            [name, email, hashedPassword, role, phone || null, date_of_birth || null, blood_group || null, address || null]
        );
        
        const userId = result.insertId;
        
        // If doctor, insert into doctors table
        if (role === 'doctor') {
            if (!specialty) {
                // Rollback user insertion if no specialty provided for doctor
                await db.query('DELETE FROM users WHERE id = ?', [userId]);
                return res.status(400).json({ error: 'Specialty is required for doctor registration' });
            }
            await db.query(
                `INSERT INTO doctors (user_id, specialty, consultation_fee, available_days)
                 VALUES (?, ?, ?, ?)`,
                [userId, specialty, consultation_fee || null, available_days || null]
            );
        }
        
        res.status(201).json({ 
            message: 'User registered successfully', 
            userId: userId 
        });
        
    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * POST /api/auth/login
 * Login user and return JWT token
 */
router.post('/login', async (req, res) => {
    const { email, password, role } = req.body;
    
    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
    }
    
    try {
        // Find user by email
        const user = await db.queryOne('SELECT * FROM users WHERE email = ?', [email]);
        if (!user) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        
        // Check if user is active
        if (user.status !== 'active') {
            return res.status(401).json({ error: 'Account is deactivated. Contact admin.' });
        }
        
        // Verify role if provided
        if (role && user.role !== role) {
            return res.status(401).json({ error: `No ${role} account found with this email` });
        }
        
        // Verify password
        const isValidPassword = await bcrypt.compare(password, user.password);
        if (!isValidPassword) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        
        // Generate token
        const token = generateToken(user.id, user.role);
        
        // Remove password from user object
        const { password: _, ...userWithoutPassword } = user;
        
        res.json({
            message: 'Login successful',
            token,
            user: userWithoutPassword
        });
        
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
 

const express = require('express');
const router = express.Router();

const db = require('../config/db');

router.get('/test', (req, res) => {
  res.send("Auth working");
});

module.exports = router;