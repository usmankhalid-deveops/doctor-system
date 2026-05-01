/**
 * HealthCare+ Appointment Routes
 * Handles appointment CRUD operations with role-based access
 */

const express = require('express');
const db = require('../config/db');

const router = express.Router();

// Middleware for authentication (assumes req.user is set from auth middleware)
function authenticate(req, res, next) {
    // This middleware expects that an auth middleware has already set req.user
    if (!req.user || !req.user.id) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    next();
}

function authorizeRoles(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user || !allowedRoles.includes(req.user.role)) {
            return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
        }
        next();
    };
}

/**
 * GET /api/appointments
 * Get appointments – patient sees own, doctor sees their schedule, admin sees all
 * Query params: status, date, doctorId, patientId
 */
router.get('/', authenticate, async (req, res) => {
    const userId = req.user.id;
    const role = req.user.role;
    const { status, date, doctorId, patientId, limit } = req.query;

    try {
        let query = `
            SELECT a.*, 
                   p.name as patient_name, p.phone as patient_phone, p.email as patient_email,
                   d.name as doctor_name, d.specialty,
                   doc.specialty as doctor_specialty, doc.consultation_fee
            FROM appointments a
            JOIN users p ON a.patient_id = p.id
            JOIN users d ON a.doctor_id = d.id
            LEFT JOIN doctors doc ON d.id = doc.user_id
            WHERE 1=1
        `;
        const params = [];

        // Role-based filtering
        if (role === 'patient') {
            query += ` AND a.patient_id = ?`;
            params.push(userId);
        } else if (role === 'doctor') {
            query += ` AND a.doctor_id = ?`;
            params.push(userId);
        } else if (role === 'admin') {
            // Admin can optionally filter by doctor or patient
            if (doctorId) {
                query += ` AND a.doctor_id = ?`;
                params.push(doctorId);
            }
            if (patientId) {
                query += ` AND a.patient_id = ?`;
                params.push(patientId);
            }
        }

        // Optional filters
        if (status) {
            query += ` AND a.status = ?`;
            params.push(status);
        }
        if (date) {
            query += ` AND a.appointment_date = ?`;
            params.push(date);
        }

        query += ` ORDER BY a.appointment_date ASC, a.time_slot ASC`;
        
        if (limit) {
            query += ` LIMIT ?`;
            params.push(parseInt(limit));
        }

        const appointments = await db.query(query, params);
        res.json({ appointments });
    } catch (error) {
        console.error('Error fetching appointments:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * GET /api/appointments/:id
 * Get a single appointment by ID
 */
router.get('/:id', authenticate, async (req, res) => {
    const appointmentId = req.params.id;
    const userId = req.user.id;
    const role = req.user.role;

    try {
        const appointment = await db.queryOne(
            `SELECT a.*, 
                    p.name as patient_name, p.phone as patient_phone, p.email as patient_email,
                    d.name as doctor_name, d.specialty
             FROM appointments a
             JOIN users p ON a.patient_id = p.id
             JOIN users d ON a.doctor_id = d.id
             WHERE a.id = ?`,
            [appointmentId]
        );

        if (!appointment) {
            return res.status(404).json({ error: 'Appointment not found' });
        }

        // Check permission
        if (role !== 'admin' && appointment.patient_id !== userId && appointment.doctor_id !== userId) {
            return res.status(403).json({ error: 'Not authorized to view this appointment' });
        }

        res.json({ appointment });
    } catch (error) {
        console.error('Error fetching appointment:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * POST /api/appointments
 * Create a new appointment (patient only)
 */
router.post('/', authenticate, authorizeRoles('patient'), async (req, res) => {
    const patientId = req.user.id;
    const { doctorId, appointment_date, time_slot, reason, notes } = req.body;

    // Validation
    if (!doctorId || !appointment_date || !time_slot) {
        return res.status(400).json({ error: 'Doctor ID, date, and time slot are required' });
    }

    // Validate date is not in the past
    const today = new Date().toISOString().split('T')[0];
    if (appointment_date < today) {
        return res.status(400).json({ error: 'Cannot book appointment in the past' });
    }

    try {
        // Check if doctor exists and is active
        const doctor = await db.queryOne(
            `SELECT u.id FROM users u 
             JOIN doctors d ON u.id = d.user_id 
             WHERE u.id = ? AND u.role = 'doctor' AND u.status = 'active'`,
            [doctorId]
        );
        if (!doctor) {
            return res.status(404).json({ error: 'Doctor not found or inactive' });
        }

        // Check if time slot is already booked (non-cancelled)
        const existing = await db.queryOne(
            `SELECT id FROM appointments 
             WHERE doctor_id = ? AND appointment_date = ? AND time_slot = ? 
             AND status NOT IN ('cancelled', 'completed')`,
            [doctorId, appointment_date, time_slot]
        );
        if (existing) {
            return res.status(409).json({ error: 'Time slot already taken' });
        }

        // Create appointment
        const result = await db.query(
            `INSERT INTO appointments (patient_id, doctor_id, appointment_date, time_slot, reason, notes, status)
             VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
            [patientId, doctorId, appointment_date, time_slot, reason || null, notes || null]
        );

        const newAppointment = await db.queryOne(
            `SELECT a.*, p.name as patient_name, d.name as doctor_name
             FROM appointments a
             JOIN users p ON a.patient_id = p.id
             JOIN users d ON a.doctor_id = d.id
             WHERE a.id = ?`,
            [result.insertId]
        );

        res.status(201).json({ appointment: newAppointment });
    } catch (error) {
        console.error('Error creating appointment:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * PUT /api/appointments/:id/cancel
 * Cancel an appointment (patient, doctor, or admin)
 */
router.put('/:id/cancel', authenticate, async (req, res) => {
    const appointmentId = req.params.id;
    const userId = req.user.id;
    const role = req.user.role;

    try {
        const appointment = await db.queryOne('SELECT * FROM appointments WHERE id = ?', [appointmentId]);
        if (!appointment) {
            return res.status(404).json({ error: 'Appointment not found' });
        }

        // Check permission
        if (role !== 'admin' && appointment.patient_id !== userId && appointment.doctor_id !== userId) {
            return res.status(403).json({ error: 'Not authorized to cancel this appointment' });
        }

        if (appointment.status === 'completed') {
            return res.status(400).json({ error: 'Cannot cancel completed appointment' });
        }
        if (appointment.status === 'cancelled') {
            return res.status(400).json({ error: 'Appointment already cancelled' });
        }

        await db.query('UPDATE appointments SET status = "cancelled" WHERE id = ?', [appointmentId]);
        res.json({ message: 'Appointment cancelled successfully' });
    } catch (error) {
        console.error('Error cancelling appointment:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * PUT /api/appointments/:id/reschedule
 * Reschedule an appointment (patient or doctor or admin)
 */
router.put('/:id/reschedule', authenticate, async (req, res) => {
    const appointmentId = req.params.id;
    const userId = req.user.id;
    const role = req.user.role;
    const { appointment_date, time_slot } = req.body;

    if (!appointment_date || !time_slot) {
        return res.status(400).json({ error: 'New date and time slot are required' });
    }

    // Validate date is not in the past
    const today = new Date().toISOString().split('T')[0];
    if (appointment_date < today) {
        return res.status(400).json({ error: 'Cannot reschedule to a past date' });
    }

    try {
        const appointment = await db.queryOne('SELECT * FROM appointments WHERE id = ?', [appointmentId]);
        if (!appointment) {
            return res.status(404).json({ error: 'Appointment not found' });
        }

        // Check permission
        if (role !== 'admin' && appointment.patient_id !== userId && appointment.doctor_id !== userId) {
            return res.status(403).json({ error: 'Not authorized to reschedule this appointment' });
        }

        if (appointment.status === 'cancelled') {
            return res.status(400).json({ error: 'Cannot reschedule cancelled appointment' });
        }
        if (appointment.status === 'completed') {
            return res.status(400).json({ error: 'Cannot reschedule completed appointment' });
        }

        // Check if new time slot is available
        const existing = await db.queryOne(
            `SELECT id FROM appointments 
             WHERE doctor_id = ? AND appointment_date = ? AND time_slot = ? 
             AND id != ? AND status NOT IN ('cancelled', 'completed')`,
            [appointment.doctor_id, appointment_date, time_slot, appointmentId]
        );
        if (existing) {
            return res.status(409).json({ error: 'New time slot is already taken' });
        }

        await db.query(
            `UPDATE appointments SET appointment_date = ?, time_slot = ?, status = 'pending' WHERE id = ?`,
            [appointment_date, time_slot, appointmentId]
        );
        res.json({ message: 'Appointment rescheduled successfully' });
    } catch (error) {
        console.error('Error rescheduling appointment:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * PATCH /api/appointments/:id/status
 * Update appointment status (doctor or admin only)
 */
router.patch('/:id/status', authenticate, authorizeRoles('doctor', 'admin'), async (req, res) => {
    const appointmentId = req.params.id;
    const { status } = req.body;
    const validStatuses = ['pending', 'confirmed', 'completed', 'cancelled'];

    if (!status || !validStatuses.includes(status)) {
        return res.status(400).json({ error: 'Invalid status. Must be pending, confirmed, completed, or cancelled' });
    }

    try {
        const appointment = await db.queryOne('SELECT * FROM appointments WHERE id = ?', [appointmentId]);
        if (!appointment) {
            return res.status(404).json({ error: 'Appointment not found' });
        }

        // If doctor, ensure they are the assigned doctor
        if (req.user.role === 'doctor' && appointment.doctor_id !== req.user.id) {
            return res.status(403).json({ error: 'You can only update status of your own appointments' });
        }

        await db.query('UPDATE appointments SET status = ? WHERE id = ?', [status, appointmentId]);
        res.json({ message: 'Appointment status updated' });
    } catch (error) {
        console.error('Error updating status:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

module.exports = router;