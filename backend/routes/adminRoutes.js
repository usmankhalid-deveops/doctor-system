/**
 * HealthCare+ Admin Routes
 * Handles admin-only operations: manage doctors, patients, system stats, reports
 * All routes require authentication and admin role
 */

const express = require('express');
const db = require('../config/db');

const router = express.Router();

// Middleware to ensure admin role (assumes req.user set by auth middleware)
function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Admin access required' });
    }
    next();
}

router.use(requireAdmin);

/**
 * GET /api/admin/stats
 * Get system-wide statistics for admin dashboard
 * Returns counts of patients, doctors, appointments, revenue, etc.
 */
router.get('/stats', async (req, res) => {
    try {
        // Get counts
        const [totalPatients] = await db.query("SELECT COUNT(*) as count FROM users WHERE role = 'patient'");
        const [totalDoctors] = await db.query("SELECT COUNT(*) as count FROM users WHERE role = 'doctor' AND status = 'active'");
        const [totalAppointments] = await db.query("SELECT COUNT(*) as count FROM appointments");
        const [pendingAppointments] = await db.query("SELECT COUNT(*) as count FROM appointments WHERE status = 'pending'");
        
        // Revenue calculation (sum of consultation fees for completed appointments)
        const [revenueResult] = await db.query(`
            SELECT SUM(d.consultation_fee) as total 
            FROM appointments a 
            JOIN doctors d ON a.doctor_id = d.user_id 
            WHERE a.status = 'completed' AND MONTH(a.appointment_date) = MONTH(CURDATE())
        `);
        const monthlyRevenue = revenueResult.total || 0;
        
        // Recent appointments count (today)
        const [todayAppointments] = await db.query(
            "SELECT COUNT(*) as count FROM appointments WHERE appointment_date = CURDATE()"
        );

        res.json({
            totalPatients: totalPatients.count,
            totalDoctors: totalDoctors.count,
            totalAppointments: totalAppointments.count,
            pendingAppointments: pendingAppointments.count,
            monthlyRevenue: monthlyRevenue,
            todayAppointments: todayAppointments.count
        });
    } catch (error) {
        console.error('Error fetching admin stats:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * GET /api/admin/doctors
 * Get all doctors with their details (including inactive)
 * Query: status (optional) - 'active', 'inactive', or 'all'
 */
router.get('/doctors', async (req, res) => {
    const { status } = req.query;
    
    try {
        let query = `
            SELECT u.id, u.name, u.email, u.phone, u.address, u.status as user_status,
                   d.specialty, d.consultation_fee, d.available_days
            FROM users u
            JOIN doctors d ON u.id = d.user_id
            WHERE u.role = 'doctor'
        `;
        const params = [];
        
        if (status && status !== 'all') {
            query += ` AND u.status = ?`;
            params.push(status);
        }
        
        query += ` ORDER BY u.name`;
        
        const doctors = await db.query(query, params);
        res.json({ doctors });
    } catch (error) {
        console.error('Error fetching doctors list:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * GET /api/admin/patients
 * Get all patients with their details
 * Query: status (optional) - 'active', 'inactive', or 'all'
 */
router.get('/patients', async (req, res) => {
    const { status } = req.query;
    
    try {
        let query = `
            SELECT id, name, email, phone, date_of_birth, blood_group, address, status, created_at
            FROM users
            WHERE role = 'patient'
        `;
        const params = [];
        
        if (status && status !== 'all') {
            query += ` AND status = ?`;
            params.push(status);
        }
        
        query += ` ORDER BY name`;
        
        const patients = await db.query(query, params);
        res.json({ patients });
    } catch (error) {
        console.error('Error fetching patients list:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * PUT /api/admin/users/:id/status
 * Activate or deactivate a user (doctor or patient)
 * Body: { status: 'active' or 'inactive' }
 */
router.put('/users/:id/status', async (req, res) => {
    const userId = req.params.id;
    const { status } = req.body;
    
    if (!status || !['active', 'inactive'].includes(status)) {
        return res.status(400).json({ error: 'Status must be "active" or "inactive"' });
    }
    
    try {
        // Check if user exists
        const user = await db.queryOne('SELECT id, role FROM users WHERE id = ?', [userId]);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        // Prevent admin from deactivating themselves? optional
        if (parseInt(userId) === req.user.id && status === 'inactive') {
            return res.status(400).json({ error: 'You cannot deactivate your own admin account' });
        }
        
        await db.query('UPDATE users SET status = ? WHERE id = ?', [status, userId]);
        res.json({ message: `User ${status === 'active' ? 'activated' : 'deactivated'} successfully` });
    } catch (error) {
        console.error('Error updating user status:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * DELETE /api/admin/users/:id
 * Permanently delete a user (doctor or patient)
 * This also cascades to related tables (appointments, health_records, doctors)
 */
router.delete('/users/:id', async (req, res) => {
    const userId = req.params.id;
    
    try {
        const user = await db.queryOne('SELECT id, role FROM users WHERE id = ?', [userId]);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        if (parseInt(userId) === req.user.id) {
            return res.status(400).json({ error: 'You cannot delete your own admin account' });
        }
        
        // Delete user (cascading should handle related records if foreign keys set)
        await db.query('DELETE FROM users WHERE id = ?', [userId]);
        res.json({ message: 'User deleted successfully' });
    } catch (error) {
        console.error('Error deleting user:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * POST /api/admin/doctors
 * Add a new doctor (admin-only)
 * Body: name, email, password, phone, specialty, consultation_fee, available_days, etc.
 */
router.post('/doctors', async (req, res) => {
    const { name, email, password, phone, specialty, consultation_fee, available_days, address } = req.body;
    
    if (!name || !email || !password || !specialty) {
        return res.status(400).json({ error: 'Name, email, password, and specialty are required' });
    }
    
    if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    
    try {
        // Check if email exists
        const existing = await db.queryOne('SELECT id FROM users WHERE email = ?', [email]);
        if (existing) {
            return res.status(409).json({ error: 'Email already registered' });
        }
        
        const bcrypt = require('bcryptjs');
        const hashedPassword = await bcrypt.hash(password, 10);
        
        // Insert into users
        const result = await db.query(
            `INSERT INTO users (name, email, password, role, phone, address, status)
             VALUES (?, ?, ?, 'doctor', ?, ?, 'active')`,
            [name, email, hashedPassword, phone || null, address || null]
        );
        const userId = result.insertId;
        
        // Insert into doctors
        await db.query(
            `INSERT INTO doctors (user_id, specialty, consultation_fee, available_days)
             VALUES (?, ?, ?, ?)`,
            [userId, specialty, consultation_fee || null, available_days || null]
        );
        
        res.status(201).json({ message: 'Doctor added successfully', doctorId: userId });
    } catch (error) {
        console.error('Error adding doctor:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * PUT /api/admin/doctors/:id
 * Update doctor details (admin-only)
 */
router.put('/doctors/:id', async (req, res) => {
    const doctorId = req.params.id;
    const { name, email, phone, specialty, consultation_fee, available_days, address, status } = req.body;
    
    try {
        // Check if doctor exists
        const doctor = await db.queryOne('SELECT id FROM users WHERE id = ? AND role = "doctor"', [doctorId]);
        if (!doctor) {
            return res.status(404).json({ error: 'Doctor not found' });
        }
        
        // Update users table
        const userUpdates = [];
        const userParams = [];
        if (name) {
            userUpdates.push('name = ?');
            userParams.push(name);
        }
        if (email) {
            userUpdates.push('email = ?');
            userParams.push(email);
        }
        if (phone) {
            userUpdates.push('phone = ?');
            userParams.push(phone);
        }
        if (address) {
            userUpdates.push('address = ?');
            userParams.push(address);
        }
        if (status) {
            userUpdates.push('status = ?');
            userParams.push(status);
        }
        if (userUpdates.length > 0) {
            userParams.push(doctorId);
            await db.query(`UPDATE users SET ${userUpdates.join(', ')} WHERE id = ?`, userParams);
        }
        
        // Update doctors table
        const docUpdates = [];
        const docParams = [];
        if (specialty) {
            docUpdates.push('specialty = ?');
            docParams.push(specialty);
        }
        if (consultation_fee !== undefined) {
            docUpdates.push('consultation_fee = ?');
            docParams.push(consultation_fee);
        }
        if (available_days) {
            docUpdates.push('available_days = ?');
            docParams.push(available_days);
        }
        if (docUpdates.length > 0) {
            docParams.push(doctorId);
            await db.query(`UPDATE doctors SET ${docUpdates.join(', ')} WHERE user_id = ?`, docParams);
        }
        
        res.json({ message: 'Doctor updated successfully' });
    } catch (error) {
        console.error('Error updating doctor:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * GET /api/admin/reports/appointments
 * Appointment report with date range
 * Query: fromDate, toDate (YYYY-MM-DD)
 */
router.get('/reports/appointments', async (req, res) => {
    const { fromDate, toDate } = req.query;
    if (!fromDate || !toDate) {
        return res.status(400).json({ error: 'fromDate and toDate are required' });
    }
    
    try {
        const appointments = await db.query(
            `SELECT a.*, 
                    p.name as patient_name, d.name as doctor_name, doc.specialty
             FROM appointments a
             JOIN users p ON a.patient_id = p.id
             JOIN users d ON a.doctor_id = d.id
             JOIN doctors doc ON d.id = doc.user_id
             WHERE a.appointment_date BETWEEN ? AND ?
             ORDER BY a.appointment_date ASC`,
            [fromDate, toDate]
        );
        
        // Summary stats
        const total = appointments.length;
        const completed = appointments.filter(a => a.status === 'completed').length;
        const cancelled = appointments.filter(a => a.status === 'cancelled').length;
        const pending = appointments.filter(a => a.status === 'pending').length;
        
        // Revenue calculation
        let totalRevenue = 0;
        appointments.forEach(a => {
            if (a.status === 'completed') {
                totalRevenue += parseFloat(a.consultation_fee || 0);
            }
        });
        
        res.json({
            appointments,
            summary: { total, completed, cancelled, pending, totalRevenue }
        });
    } catch (error) {
        console.error('Error generating appointment report:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * GET /api/admin/reports/top-doctors
 * Top doctors by number of appointments (or revenue)
 * Query: period (month, year) - default current month
 */
router.get('/reports/top-doctors', async (req, res) => {
    const { period = 'month' } = req.query;
    
    let dateCondition = '';
    if (period === 'month') {
        dateCondition = "AND a.appointment_date >= DATE_FORMAT(CURDATE(), '%Y-%m-01')";
    } else if (period === 'year') {
        dateCondition = "AND YEAR(a.appointment_date) = YEAR(CURDATE())";
    }
    
    try {
        const topDoctors = await db.query(`
            SELECT d.user_id as id, u.name, doc.specialty, 
                   COUNT(a.id) as appointment_count,
                   SUM(CASE WHEN a.status = 'completed' THEN doc.consultation_fee ELSE 0 END) as revenue
            FROM appointments a
            JOIN doctors d ON a.doctor_id = d.user_id
            JOIN users u ON d.user_id = u.id
            JOIN doctors doc ON u.id = doc.user_id
            WHERE a.status != 'cancelled' ${dateCondition}
            GROUP BY d.user_id
            ORDER BY appointment_count DESC
            LIMIT 10
        `);
        res.json({ topDoctors });
    } catch (error) {
        console.error('Error fetching top doctors:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

module.exports = router;