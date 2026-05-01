/**
 * HealthCare+ Doctor Model
 * Handles all doctor-specific database operations
 */

const db = require('../config/db');

class Doctor {
    /**
     * Find doctor details by user ID
     * @param {number} userId - User ID (references users table)
     * @returns {Promise<Object|null>}
     */
    static async findByUserId(userId) {
        return await db.queryOne(
            `SELECT u.id, u.name, u.email, u.phone, u.address, u.status,
                    d.specialty, d.consultation_fee, d.available_days
             FROM users u
             JOIN doctors d ON u.id = d.user_id
             WHERE u.id = ? AND u.role = 'doctor'`,
            [userId]
        );
    }

    /**
     * Find doctor by ID (alias for findByUserId)
     * @param {number} id - Doctor user ID
     * @returns {Promise<Object|null>}
     */
    static async findById(id) {
        return await this.findByUserId(id);
    }

    /**
     * Find all doctors with optional filters
     * @param {Object} filters - { specialty, status, limit, offset }
     * @returns {Promise<Array>}
     */
    static async findAll(filters = {}) {
        let query = `
            SELECT u.id, u.name, u.email, u.phone, u.address, u.status,
                   d.specialty, d.consultation_fee, d.available_days
            FROM users u
            JOIN doctors d ON u.id = d.user_id
            WHERE u.role = 'doctor'
        `;
        const params = [];

        if (filters.specialty) {
            query += ` AND d.specialty LIKE ?`;
            params.push(`%${filters.specialty}%`);
        }
        if (filters.status) {
            query += ` AND u.status = ?`;
            params.push(filters.status);
        }

        query += ` ORDER BY u.name`;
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
     * Get all active doctors (simplified for public listing)
     * @returns {Promise<Array>}
     */
    static async getActiveDoctors() {
        return await this.findAll({ status: 'active' });
    }

    /**
     * Create a new doctor (user + doctor record)
     * @param {Object} doctorData - { name, email, password, phone, address, specialty, consultation_fee, available_days }
     * @returns {Promise<number>} - New doctor user ID
     */
    static async create(doctorData) {
        const { name, email, password, phone, address, specialty, consultation_fee, available_days } = doctorData;
        
        // Hash password (should be done in controller/service)
        // This model expects password already hashed, or you can hash here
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
        
        return userId;
    }

    /**
     * Update doctor profile (users + doctors tables)
     * @param {number} userId - Doctor user ID
     * @param {Object} updates - Fields to update (name, email, phone, address, status, specialty, consultation_fee, available_days)
     * @returns {Promise<boolean>}
     */
    static async update(userId, updates) {
        // Update users table
        const userAllowedFields = ['name', 'email', 'phone', 'address', 'status'];
        const userFields = [];
        const userValues = [];
        for (const field of userAllowedFields) {
            if (updates[field] !== undefined) {
                userFields.push(`${field} = ?`);
                userValues.push(updates[field]);
            }
        }
        if (userFields.length > 0) {
            userValues.push(userId);
            await db.query(`UPDATE users SET ${userFields.join(', ')} WHERE id = ?`, userValues);
        }

        // Update doctors table
        const docAllowedFields = ['specialty', 'consultation_fee', 'available_days'];
        const docFields = [];
        const docValues = [];
        for (const field of docAllowedFields) {
            if (updates[field] !== undefined) {
                docFields.push(`${field} = ?`);
                docValues.push(updates[field]);
            }
        }
        if (docFields.length > 0) {
            docValues.push(userId);
            await db.query(`UPDATE doctors SET ${docFields.join(', ')} WHERE user_id = ?`, docValues);
        }

        return true;
    }

    /**
     * Update doctor's availability days
     * @param {number} userId - Doctor user ID
     * @param {string} availableDays - e.g., 'Mon,Wed,Fri' or JSON string
     * @returns {Promise<boolean>}
     */
    static async updateAvailability(userId, availableDays) {
        await db.query('UPDATE doctors SET available_days = ? WHERE user_id = ?', [availableDays, userId]);
        return true;
    }

    /**
     * Update consultation fee
     * @param {number} userId - Doctor user ID
     * @param {number} fee - Consultation fee
     * @returns {Promise<boolean>}
     */
    static async updateFee(userId, fee) {
        await db.query('UPDATE doctors SET consultation_fee = ? WHERE user_id = ?', [fee, userId]);
        return true;
    }

    /**
     * Get list of patients that have appointments with this doctor
     * @param {number} doctorId - Doctor user ID
     * @returns {Promise<Array>}
     */
    static async getPatients(doctorId) {
        return await db.query(
            `SELECT DISTINCT u.id, u.name, u.email, u.phone, u.date_of_birth, u.blood_group
             FROM users u
             JOIN appointments a ON u.id = a.patient_id
             WHERE a.doctor_id = ? AND u.role = 'patient'
             ORDER BY u.name`,
            [doctorId]
        );
    }

    /**
     * Get doctor's appointment statistics
     * @param {number} doctorId - Doctor user ID
     * @returns {Promise<Object>}
     */
    static async getStats(doctorId) {
        const [totalAppointments] = await db.query(
            'SELECT COUNT(*) as count FROM appointments WHERE doctor_id = ?',
            [doctorId]
        );
        const [completedAppointments] = await db.query(
            'SELECT COUNT(*) as count FROM appointments WHERE doctor_id = ? AND status = "completed"',
            [doctorId]
        );
        const [upcomingAppointments] = await db.query(
            'SELECT COUNT(*) as count FROM appointments WHERE doctor_id = ? AND appointment_date >= CURDATE() AND status NOT IN ("cancelled", "completed")',
            [doctorId]
        );
        const [uniquePatients] = await db.query(
            'SELECT COUNT(DISTINCT patient_id) as count FROM appointments WHERE doctor_id = ?',
            [doctorId]
        );
        return {
            totalAppointments: totalAppointments.count,
            completedAppointments: completedAppointments.count,
            upcomingAppointments: upcomingAppointments.count,
            uniquePatients: uniquePatients.count
        };
    }

    /**
     * Get doctor's weekly schedule (parsed from available_days if JSON)
     * @param {number} doctorId - Doctor user ID
     * @returns {Promise<Object|null>}
     */
    static async getSchedule(doctorId) {
        const doctor = await this.findByUserId(doctorId);
        if (!doctor) return null;
        // Assume available_days can be JSON string or comma-separated
        try {
            return JSON.parse(doctor.available_days || '{}');
        } catch {
            // Fallback: return raw string
            return { availableDays: doctor.available_days };
        }
    }

    /**
     * Delete a doctor (hard delete from both tables)
     * @param {number} userId - Doctor user ID
     * @returns {Promise<boolean>}
     */
    static async delete(userId) {
        await db.query('DELETE FROM doctors WHERE user_id = ?', [userId]);
        await db.query('DELETE FROM users WHERE id = ?', [userId]);
        return true;
    }

    /**
     * Count total doctors
     * @param {string|null} status - Optional status filter ('active', 'inactive')
     * @returns {Promise<number>}
     */
    static async count(status = null) {
        let query = `
            SELECT COUNT(*) as count FROM users u
            JOIN doctors d ON u.id = d.user_id
            WHERE u.role = 'doctor'
        `;
        const params = [];
        if (status) {
            query += ` AND u.status = ?`;
            params.push(status);
        }
        const result = await db.queryOne(query, params);
        return result.count;
    }
}

module.exports = Doctor;