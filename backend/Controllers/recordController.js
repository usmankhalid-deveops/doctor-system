/**
 * HealthCare+ Health Records Controller
 * Business logic for health record CRUD operations
 */

const db = require('../config/db');

/**
 * Get health records based on user role and filters
 * @param {Object} req - Express request object (expects req.user from auth)
 * @param {Object} res - Express response object
 */
exports.getRecords = async (req, res) => {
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
};

/**
 * Get a single health record by ID
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.getRecordById = async (req, res) => {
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
        let authorized = false;
        if (role === 'admin') authorized = true;
        else if (role === 'patient' && record.patient_id === userId) authorized = true;
        else if (role === 'doctor' && record.doctor_id === userId) authorized = true;

        if (!authorized) {
            return res.status(403).json({ error: 'Not authorized to view this record' });
        }

        res.json({ record });
    } catch (error) {
        console.error('Error fetching record:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

/**
 * Upload a new health record
 * Supports file upload via multer (expects req.file)
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.uploadRecord = async (req, res) => {
    const userId = req.user.id;
    const role = req.user.role;
    let { patient_id, title, type, record_date, doctor_name, description } = req.body;

    // For patients, patient_id is themselves
    if (role === 'patient') {
        patient_id = userId;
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

        // Handle file upload if multer used
        let file_url = null;
        if (req.file) {
            // Assuming multer saves file and returns filename/path
            // You can customize based on your storage setup
            file_url = `/uploads/records/${req.file.filename}`;
        } else if (req.body.file_url) {
            file_url = req.body.file_url; // fallback for API testing
        }

        const result = await db.query(
            `INSERT INTO health_records (patient_id, doctor_id, title, type, record_date, doctor_name, description, file_url)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [patient_id, (role === 'doctor' ? userId : null), title, type, record_date, doctor_name || null, description || null, file_url]
        );

        res.status(201).json({ message: 'Record uploaded successfully', recordId: result.insertId });
    } catch (error) {
        console.error('Error uploading record:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

/**
 * Delete a health record (admin or owner patient/doctor)
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.deleteRecord = async (req, res) => {
    const recordId = req.params.id;
    const userId = req.user.id;
    const role = req.user.role;

    try {
        const record = await db.queryOne('SELECT * FROM health_records WHERE id = ?', [recordId]);
        if (!record) {
            return res.status(404).json({ error: 'Record not found' });
        }

        // Authorization check
        let authorized = false;
        if (role === 'admin') authorized = true;
        else if (role === 'patient' && record.patient_id === userId) authorized = true;
        else if (role === 'doctor' && record.doctor_id === userId) authorized = true;

        if (!authorized) {
            return res.status(403).json({ error: 'Not authorized to delete this record' });
        }

        // Optionally delete physical file if stored
        // if (record.file_url) { fs.unlinkSync(path.join(__dirname, '..', record.file_url)); }

        await db.query('DELETE FROM health_records WHERE id = ?', [recordId]);
        res.json({ message: 'Record deleted successfully' });
    } catch (error) {
        console.error('Error deleting record:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

/**
 * Download the file associated with a health record
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.downloadRecord = async (req, res) => {
    const recordId = req.params.id;
    const userId = req.user.id;
    const role = req.user.role;

    try {
        const record = await db.queryOne('SELECT file_url, patient_id, doctor_id, title FROM health_records WHERE id = ?', [recordId]);
        if (!record) {
            return res.status(404).json({ error: 'Record not found' });
        }

        // Authorization
        let authorized = false;
        if (role === 'admin') authorized = true;
        else if (role === 'patient' && record.patient_id === userId) authorized = true;
        else if (role === 'doctor' && record.doctor_id === userId) authorized = true;

        if (!authorized) {
            return res.status(403).json({ error: 'Not authorized to download this record' });
        }

        if (!record.file_url) {
            return res.status(404).json({ error: 'No file attached to this record' });
        }

        // For a real implementation, serve the file from storage.
        // This example returns a download link, but you could stream the file.
        // To actually send file: res.sendFile(path.join(__dirname, '..', record.file_url));
        res.json({ downloadUrl: record.file_url, filename: record.title });
    } catch (error) {
        console.error('Error downloading record:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};