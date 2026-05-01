/**
 * HealthCare+ Health Record Model
 * Handles all health record-related database operations
 */

const db = require('../config/db');

class HealthRecord {
    /**
     * Create a new health record
     * @param {Object} recordData - { patient_id, doctor_id, title, type, record_date, doctor_name, description, file_url }
     * @returns {Promise<number>} - New record ID
     */
    static async create(recordData) {
        const { patient_id, doctor_id, title, type, record_date, doctor_name, description, file_url } = recordData;
        
        const result = await db.query(
            `INSERT INTO health_records (patient_id, doctor_id, title, type, record_date, doctor_name, description, file_url)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [patient_id, doctor_id || null, title, type, record_date, doctor_name || null, description || null, file_url || null]
        );
        return result.insertId;
    }

    /**
     * Find health record by ID with patient and doctor details
     * @param {number} id - Record ID
     * @returns {Promise<Object|null>}
     */
    static async findById(id) {
        return await db.queryOne(
            `SELECT hr.*, 
                    u.name as patient_name, u.email as patient_email,
                    d.name as doctor_name
             FROM health_records hr
             JOIN users u ON hr.patient_id = u.id
             LEFT JOIN users d ON hr.doctor_id = d.id
             WHERE hr.id = ?`,
            [id]
        );
    }

    /**
     * Find health records by patient ID
     * @param {number} patientId - Patient user ID
     * @param {Object} options - { type, fromDate, toDate, limit, offset }
     * @returns {Promise<Array>}
     */
    static async findByPatient(patientId, options = {}) {
        let query = `
            SELECT hr.*, 
                   d.name as doctor_name
            FROM health_records hr
            LEFT JOIN users d ON hr.doctor_id = d.id
            WHERE hr.patient_id = ?
        `;
        const params = [patientId];

        if (options.type && options.type !== 'all') {
            query += ` AND hr.type = ?`;
            params.push(options.type);
        }
        if (options.fromDate) {
            query += ` AND hr.record_date >= ?`;
            params.push(options.fromDate);
        }
        if (options.toDate) {
            query += ` AND hr.record_date <= ?`;
            params.push(options.toDate);
        }

        query += ` ORDER BY hr.record_date DESC`;
        
        if (options.limit) {
            query += ` LIMIT ?`;
            params.push(options.limit);
        }
        if (options.offset) {
            query += ` OFFSET ?`;
            params.push(options.offset);
        }

        return await db.query(query, params);
    }

    /**
     * Find health records by doctor ID (records created by this doctor)
     * @param {number} doctorId - Doctor user ID
     * @param {Object} options - { patientId, type, fromDate, toDate, limit }
     * @returns {Promise<Array>}
     */
    static async findByDoctor(doctorId, options = {}) {
        let query = `
            SELECT hr.*, 
                   u.name as patient_name, u.email as patient_email
            FROM health_records hr
            JOIN users u ON hr.patient_id = u.id
            WHERE hr.doctor_id = ?
        `;
        const params = [doctorId];

        if (options.patientId) {
            query += ` AND hr.patient_id = ?`;
            params.push(options.patientId);
        }
        if (options.type && options.type !== 'all') {
            query += ` AND hr.type = ?`;
            params.push(options.type);
        }
        if (options.fromDate) {
            query += ` AND hr.record_date >= ?`;
            params.push(options.fromDate);
        }
        if (options.toDate) {
            query += ` AND hr.record_date <= ?`;
            params.push(options.toDate);
        }

        query += ` ORDER BY hr.record_date DESC`;
        
        if (options.limit) {
            query += ` LIMIT ?`;
            params.push(options.limit);
        }

        return await db.query(query, params);
    }

    /**
     * Get all health records (admin only) with optional filters
     * @param {Object} filters - { patientId, type, fromDate, toDate, limit, offset }
     * @returns {Promise<Array>}
     */
    static async findAll(filters = {}) {
        let query = `
            SELECT hr.*, 
                   u.name as patient_name, d.name as doctor_name
            FROM health_records hr
            JOIN users u ON hr.patient_id = u.id
            LEFT JOIN users d ON hr.doctor_id = d.id
            WHERE 1=1
        `;
        const params = [];

        if (filters.patientId) {
            query += ` AND hr.patient_id = ?`;
            params.push(filters.patientId);
        }
        if (filters.type && filters.type !== 'all') {
            query += ` AND hr.type = ?`;
            params.push(filters.type);
        }
        if (filters.fromDate) {
            query += ` AND hr.record_date >= ?`;
            params.push(filters.fromDate);
        }
        if (filters.toDate) {
            query += ` AND hr.record_date <= ?`;
            params.push(filters.toDate);
        }

        query += ` ORDER BY hr.record_date DESC`;
        
        if (filters.limit) {
            query += ` LIMIT ?`;
            params.push(filters.limit);
        }
        if (filters.offset) {
            query += ` OFFSET ?`;
            params.push(filters.offset);
        }

        return await db.query(query, params);
    }

    /**
     * Update a health record
     * @param {number} id - Record ID
     * @param {Object} updates - Fields to update (title, type, record_date, doctor_name, description, file_url)
     * @returns {Promise<boolean>}
     */
    static async update(id, updates) {
        const allowedFields = ['title', 'type', 'record_date', 'doctor_name', 'description', 'file_url'];
        const fields = [];
        const values = [];
        
        for (const field of allowedFields) {
            if (updates[field] !== undefined) {
                fields.push(`${field} = ?`);
                values.push(updates[field]);
            }
        }
        
        if (fields.length === 0) return false;
        
        values.push(id);
        await db.query(`UPDATE health_records SET ${fields.join(', ')} WHERE id = ?`, values);
        return true;
    }

    /**
     * Delete a health record
     * @param {number} id - Record ID
     * @returns {Promise<boolean>}
     */
    static async delete(id) {
        await db.query('DELETE FROM health_records WHERE id = ?', [id]);
        return true;
    }

    /**
     * Count health records for a patient
     * @param {number} patientId - Patient user ID
     * @param {string|null} type - Optional type filter
     * @returns {Promise<number>}
     */
    static async countByPatient(patientId, type = null) {
        let query = 'SELECT COUNT(*) as count FROM health_records WHERE patient_id = ?';
        const params = [patientId];
        if (type) {
            query += ` AND type = ?`;
            params.push(type);
        }
        const result = await db.queryOne(query, params);
        return result.count;
    }

    /**
     * Get latest health records for a patient (most recent N)
     * @param {number} patientId - Patient user ID
     * @param {number} limit - Number of records
     * @returns {Promise<Array>}
     */
    static async getLatest(patientId, limit = 5) {
        return await db.query(
            `SELECT hr.*, d.name as doctor_name
             FROM health_records hr
             LEFT JOIN users d ON hr.doctor_id = d.id
             WHERE hr.patient_id = ?
             ORDER BY hr.record_date DESC
             LIMIT ?`,
            [patientId, limit]
        );
    }

    /**
     * Get records by type for a patient
     * @param {number} patientId - Patient user ID
     * @param {string} type - 'prescription', 'lab', 'diagnosis'
     * @returns {Promise<Array>}
     */
    static async findByType(patientId, type) {
        return await db.query(
            `SELECT hr.*, d.name as doctor_name
             FROM health_records hr
             LEFT JOIN users d ON hr.doctor_id = d.id
             WHERE hr.patient_id = ? AND hr.type = ?
             ORDER BY hr.record_date DESC`,
            [patientId, type]
        );
    }
}

module.exports = HealthRecord;