/**
 * HealthCare+ Appointment Model
 * Handles all appointment-related database operations
 */

const db = require('../config/db');

class Appointment {
    /**
     * Create a new appointment
     * @param {Object} appointmentData - { patient_id, doctor_id, appointment_date, time_slot, reason, notes, status }
     * @returns {Promise<number>} - New appointment ID
     */
    static async create(appointmentData) {
        const { patient_id, doctor_id, appointment_date, time_slot, reason, notes, status = 'pending' } = appointmentData;
        
        const result = await db.query(
            `INSERT INTO appointments (patient_id, doctor_id, appointment_date, time_slot, reason, notes, status)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [patient_id, doctor_id, appointment_date, time_slot, reason || null, notes || null, status]
        );
        return result.insertId;
    }

    /**
     * Find appointment by ID with patient and doctor details
     * @param {number} id - Appointment ID
     * @returns {Promise<Object|null>}
     */
    static async findById(id) {
        return await db.queryOne(
            `SELECT a.*, 
                    p.name as patient_name, p.phone as patient_phone, p.email as patient_email,
                    d.name as doctor_name, d.specialty,
                    doc.specialty as doctor_specialty, doc.consultation_fee
             FROM appointments a
             JOIN users p ON a.patient_id = p.id
             JOIN users d ON a.doctor_id = d.id
             LEFT JOIN doctors doc ON d.id = doc.user_id
             WHERE a.id = ?`,
            [id]
        );
    }

    /**
     * Find appointments by patient ID
     * @param {number} patientId - Patient user ID
     * @param {Object} options - { status, fromDate, toDate, limit, offset }
     * @returns {Promise<Array>}
     */
    static async findByPatient(patientId, options = {}) {
        let query = `
            SELECT a.*, d.name as doctor_name, doc.specialty, doc.consultation_fee
            FROM appointments a
            JOIN users d ON a.doctor_id = d.id
            LEFT JOIN doctors doc ON d.id = doc.user_id
            WHERE a.patient_id = ?
        `;
        const params = [patientId];

        if (options.status) {
            query += ` AND a.status = ?`;
            params.push(options.status);
        }
        if (options.fromDate) {
            query += ` AND a.appointment_date >= ?`;
            params.push(options.fromDate);
        }
        if (options.toDate) {
            query += ` AND a.appointment_date <= ?`;
            params.push(options.toDate);
        }

        query += ` ORDER BY a.appointment_date ASC, a.time_slot ASC`;
        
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
     * Find appointments by doctor ID
     * @param {number} doctorId - Doctor user ID
     * @param {Object} options - { status, date, fromDate, toDate, limit }
     * @returns {Promise<Array>}
     */
    static async findByDoctor(doctorId, options = {}) {
        let query = `
            SELECT a.*, p.name as patient_name, p.phone as patient_phone, p.email as patient_email
            FROM appointments a
            JOIN users p ON a.patient_id = p.id
            WHERE a.doctor_id = ?
        `;
        const params = [doctorId];

        if (options.status) {
            query += ` AND a.status = ?`;
            params.push(options.status);
        }
        if (options.date) {
            query += ` AND a.appointment_date = ?`;
            params.push(options.date);
        }
        if (options.fromDate) {
            query += ` AND a.appointment_date >= ?`;
            params.push(options.fromDate);
        }
        if (options.toDate) {
            query += ` AND a.appointment_date <= ?`;
            params.push(options.toDate);
        }

        query += ` ORDER BY a.appointment_date ASC, a.time_slot ASC`;
        
        if (options.limit) {
            query += ` LIMIT ?`;
            params.push(options.limit);
        }

        return await db.query(query, params);
    }

    /**
     * Get all appointments (admin only) with optional filters
     * @param {Object} filters - { status, doctorId, patientId, fromDate, toDate, limit, offset }
     * @returns {Promise<Array>}
     */
    static async findAll(filters = {}) {
        let query = `
            SELECT a.*, 
                   p.name as patient_name, d.name as doctor_name, doc.specialty
            FROM appointments a
            JOIN users p ON a.patient_id = p.id
            JOIN users d ON a.doctor_id = d.id
            LEFT JOIN doctors doc ON d.id = doc.user_id
            WHERE 1=1
        `;
        const params = [];

        if (filters.status) {
            query += ` AND a.status = ?`;
            params.push(filters.status);
        }
        if (filters.doctorId) {
            query += ` AND a.doctor_id = ?`;
            params.push(filters.doctorId);
        }
        if (filters.patientId) {
            query += ` AND a.patient_id = ?`;
            params.push(filters.patientId);
        }
        if (filters.fromDate) {
            query += ` AND a.appointment_date >= ?`;
            params.push(filters.fromDate);
        }
        if (filters.toDate) {
            query += ` AND a.appointment_date <= ?`;
            params.push(filters.toDate);
        }

        query += ` ORDER BY a.appointment_date DESC, a.time_slot ASC`;
        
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
     * Update appointment status
     * @param {number} id - Appointment ID
     * @param {string} status - 'pending', 'confirmed', 'completed', 'cancelled'
     * @returns {Promise<boolean>}
     */
    static async updateStatus(id, status) {
        await db.query('UPDATE appointments SET status = ? WHERE id = ?', [status, id]);
        return true;
    }

    /**
     * Cancel appointment (set status to 'cancelled')
     * @param {number} id - Appointment ID
     * @returns {Promise<boolean>}
     */
    static async cancel(id) {
        await this.updateStatus(id, 'cancelled');
        return true;
    }

    /**
     * Reschedule appointment (update date and time, reset status to pending)
     * @param {number} id - Appointment ID
     * @param {string} newDate - YYYY-MM-DD
     * @param {string} newTimeSlot - e.g., '10:00 AM'
     * @returns {Promise<boolean>}
     */
    static async reschedule(id, newDate, newTimeSlot) {
        await db.query(
            'UPDATE appointments SET appointment_date = ?, time_slot = ?, status = "pending" WHERE id = ?',
            [newDate, newTimeSlot, id]
        );
        return true;
    }

    /**
     * Confirm an appointment (set status to 'confirmed')
     * @param {number} id - Appointment ID
     * @returns {Promise<boolean>}
     */
    static async confirm(id) {
        await this.updateStatus(id, 'confirmed');
        return true;
    }

    /**
     * Complete an appointment (set status to 'completed')
     * @param {number} id - Appointment ID
     * @returns {Promise<boolean>}
     */
    static async complete(id) {
        await this.updateStatus(id, 'completed');
        return true;
    }

    /**
     * Check if a time slot is available for a doctor
     * @param {number} doctorId - Doctor ID
     * @param {string} date - YYYY-MM-DD
     * @param {string} timeSlot - e.g., '10:00 AM'
     * @param {number|null} excludeId - Appointment ID to exclude (for reschedule)
     * @returns {Promise<boolean>}
     */
    static async isTimeSlotAvailable(doctorId, date, timeSlot, excludeId = null) {
        let query = `
            SELECT id FROM appointments 
            WHERE doctor_id = ? AND appointment_date = ? AND time_slot = ? 
            AND status NOT IN ('cancelled', 'completed')
        `;
        const params = [doctorId, date, timeSlot];
        if (excludeId) {
            query += ` AND id != ?`;
            params.push(excludeId);
        }
        const existing = await db.queryOne(query, params);
        return !existing;
    }

    /**
     * Count appointments for a patient or doctor with optional status filter
     * @param {string} role - 'patient' or 'doctor'
     * @param {number} userId - User ID
     * @param {string|null} status - Optional status filter
     * @returns {Promise<number>}
     */
    static async count(role, userId, status = null) {
        let field = role === 'patient' ? 'patient_id' : 'doctor_id';
        let query = `SELECT COUNT(*) as count FROM appointments WHERE ${field} = ?`;
        const params = [userId];
        if (status) {
            query += ` AND status = ?`;
            params.push(status);
        }
        const result = await db.queryOne(query, params);
        return result.count;
    }

    /**
     * Get upcoming appointments for a patient or doctor
     * @param {string} role - 'patient' or 'doctor'
     * @param {number} userId - User ID
     * @param {number} limit - Max number of appointments
     * @returns {Promise<Array>}
     */
    static async getUpcoming(role, userId, limit = 5) {
        const field = role === 'patient' ? 'patient_id' : 'doctor_id';
        const query = `
            SELECT a.*, 
                   ${role === 'patient' ? 'd.name as doctor_name' : 'p.name as patient_name'}
            FROM appointments a
            JOIN users ${role === 'patient' ? 'd ON a.doctor_id = d.id' : 'p ON a.patient_id = p.id'}
            WHERE a.${field} = ? 
              AND a.appointment_date >= CURDATE() 
              AND a.status NOT IN ('cancelled', 'completed')
            ORDER BY a.appointment_date ASC, a.time_slot ASC
            LIMIT ?
        `;
        return await db.query(query, [userId, limit]);
    }
}

module.exports = Appointment;