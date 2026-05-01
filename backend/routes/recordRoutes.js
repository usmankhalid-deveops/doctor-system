/**
 * HealthCare+ Health Records Routes
 * Handles CRUD operations for patient health records
 */

const express = require('express');
const db = require('../config/db');

const router = express.Router();

// Middleware (authentication & authorization) - assume req.user set by global auth middleware

/**
 * GET /api/records
 * Fetch health records – patient sees own, doctor sees patient's (requires patientId query), admin sees all/filtered
 * Query params: type (prescription/lab/diagnosis), dateFrom, dateTo, patientId, limit
 */
router.get('/', async (req, res) => {
    const userId = req.user.id;
    const role = req.user.role;
    const { type, dateFrom, dateTo, patientId, limit } = req.query;

    try {
        let query = `
            SELECT hr.*, 
                   u.name as patient_name, u.email as patient_email,
                   d.name as doctor_name
            FROM health_records hr
            JOIN users u ON hr.patient_id = u.id
            LEFT JOIN users d ON hr.doctor_id = d.id
            WHERE 1=1
        `;
        const params = [];

        // Role-based access
        if (role === 'patient') {
            query += ` AND hr.patient_id = ?`;
            params.push(userId);
        } else if (role === 'doctor') {
            if (!patientId) {
                return res.status(400).json({ error: 'patientId query parameter required for doctor' });
            }
            query += ` AND hr.patient_id = ?`;
            params.push(patientId);
        } else if (role === 'admin') {
            if (patientId) {
                query += ` AND hr.patient_id = ?`;
                params.push(patientId);
            }
        }

        // Optional filters
        if (type && type !== 'all') {
            query += ` AND hr.type = ?`;
            params.push(type);
        }
        if (dateFrom) {
            query += ` AND hr.record_date >= ?`;
            params.push(dateFrom);
        }
        if (dateTo) {
            query += ` AND hr.record_date <= ?`;
            params.push(dateTo);
        }

        query += ` ORDER BY hr.record_date DESC`;
        if (limit) {
            query += ` LIMIT ?`;
            params.push(parseInt(limit));
        }

        const records = await db.query(query, params);
        res.json({ records });
    } catch (error) {
        console.error('Error fetching health records:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * GET /api/records/:id
 * Fetch a single health record by ID
 */
router.get('/:id', async (req, res) => {
    const recordId = req.params.id;
    const userId = req.user.id;
    const role = req.user.role;

    try {
        const record = await db.queryOne(
            `SELECT hr.*, 
                    u.name as patient_name, u.email as patient_email,
                    d.name as doctor_name
             FROM health_records hr
             JOIN users u ON hr.patient_id = u.id
             LEFT JOIN users d ON hr.doctor_id = d.id
             WHERE hr.id = ?`,
            [recordId]
        );

        if (!record) {
            return res.status(404).json({ error: 'Record not found' });
        }

        // Check permission
        if (role !== 'admin' && record.patient_id !== userId && (role !== 'doctor' || record.doctor_id !== userId)) {
            return res.status(403).json({ error: 'Not authorized to view this record' });
        }

        res.json({ record });
    } catch (error) {
        console.error('Error fetching record:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * POST /api/records
 * Upload a new health record (patient uploads own; doctor uploads for patient)
 * Expects multipart/form-data with file upload (file handling to be added)
 */
router.post('/', async (req, res) => {
    const userId = req.user.id;
    const role = req.user.role;
    let { patient_id, title, type, record_date, doctor_name, description, file_url } = req.body;

    // For patients, patient_id is themselves
    if (role === 'patient') {
        patient_id = userId;
        // Patient can optionally specify doctor_name or leave null
    } else if (role === 'doctor') {
        if (!patient_id) {
            return res.status(400).json({ error: 'patient_id is required for doctor upload' });
        }
    } else if (role === 'admin') {
        if (!patient_id) {
            return res.status(400).json({ error: 'patient_id is required for admin upload' });
        }
    }

    // Validation
    if (!title || !type || !record_date) {
        return res.status(400).json({ error: 'Title, type, and record date are required' });
    }
    const validTypes = ['prescription', 'lab', 'diagnosis'];
    if (!validTypes.includes(type)) {
        return res.status(400).json({ error: 'Invalid type. Must be prescription, lab, or diagnosis' });
    }

    try {
        // Check that patient exists
        const patient = await db.queryOne('SELECT id FROM users WHERE id = ? AND role = "patient"', [patient_id]);
        if (!patient) {
            return res.status(404).json({ error: 'Patient not found' });
        }

        // If file upload is handled via multer, file info would be in req.file
        // For now, allow file_url from body (simplified)
        const result = await db.query(
            `INSERT INTO health_records (patient_id, doctor_id, title, type, record_date, doctor_name, description, file_url)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [patient_id, (role === 'doctor' ? userId : null), title, type, record_date, doctor_name || null, description || null, file_url || null]
        );

        res.status(201).json({ message: 'Record uploaded successfully', recordId: result.insertId });
    } catch (error) {
        console.error('Error uploading record:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * DELETE /api/records/:id
 * Delete a health record (admin or owner patient/doctor)
 */
router.delete('/:id', async (req, res) => {
    const recordId = req.params.id;
    const userId = req.user.id;
    const role = req.user.role;

    try {
        const record = await db.queryOne('SELECT * FROM health_records WHERE id = ?', [recordId]);
        if (!record) {
            return res.status(404).json({ error: 'Record not found' });
        }

        // Check permission
        let authorized = false;
        if (role === 'admin') authorized = true;
        else if (role === 'patient' && record.patient_id === userId) authorized = true;
        else if (role === 'doctor' && record.doctor_id === userId) authorized = true;

        if (!authorized) {
            return res.status(403).json({ error: 'Not authorized to delete this record' });
        }

        await db.query('DELETE FROM health_records WHERE id = ?', [recordId]);
        res.json({ message: 'Record deleted successfully' });
    } catch (error) {
        console.error('Error deleting record:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * GET /api/records/:id/download
 * Download the file associated with a health record (if any)
 */
router.get('/:id/download', async (req, res) => {
    const recordId = req.params.id;
    const userId = req.user.id;
    const role = req.user.role;

    try {
        const record = await db.queryOne('SELECT file_url, patient_id, doctor_id FROM health_records WHERE id = ?', [recordId]);
        if (!record) {
            return res.status(404).json({ error: 'Record not found' });
        }

        // Check permission
        let authorized = false;
        if (role === 'admin') authorized = true;
        else if (role === 'patient' && record.patient_id === userId) authorized = true;
        else if (role === 'doctor' && record.doctor_id === userId) authorized = true;

        if (!authorized) {
            return res.status(403).json({ error: 'Not authorized' });
        }

        if (!record.file_url) {
            return res.status(404).json({ error: 'No file attached to this record' });
        }

        // For demo: just return the URL. In production, you'd stream the file.
        // You can also implement static file serving.
        res.json({ downloadUrl: record.file_url });
    } catch (error) {
        console.error('Error downloading record:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

module.exports = router;