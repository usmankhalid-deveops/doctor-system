/**
 * HealthCare+ User Model
 * Handles all user-related database operations
 */

const db = require('../config/db');
const bcrypt = require('bcryptjs');

class User {
    /**
     * Find a user by ID
     * @param {number} id - User ID
     * @returns {Promise<Object|null>}
     */
    static async findById(id) {
        return await db.queryOne('SELECT id, name, email, role, phone, date_of_birth, blood_group, address, status, created_at FROM users WHERE id = ?', [id]);
    }

    /**
     * Find a user by email
     * @param {string} email - User email
     * @returns {Promise<Object|null>}
     */
    static async findByEmail(email) {
        return await db.queryOne('SELECT * FROM users WHERE email = ?', [email]);
    }

    /**
     * Find all users with optional role filter
     * @param {string|null} role - 'patient', 'doctor', 'admin', or null for all
     * @returns {Promise<Array>}
     */
    static async findAll(role = null) {
        let query = 'SELECT id, name, email, role, phone, status, created_at FROM users';
        const params = [];
        if (role) {
            query += ' WHERE role = ?';
            params.push(role);
        }
        query += ' ORDER BY name';
        return await db.query(query, params);
    }

    /**
     * Create a new user
     * @param {Object} userData - { name, email, password, role, phone, date_of_birth, blood_group, address }
     * @returns {Promise<number>} - New user ID
     */
    static async create(userData) {
        const { name, email, password, role, phone, date_of_birth, blood_group, address } = userData;
        
        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);
        
        const result = await db.query(
            `INSERT INTO users (name, email, password, role, phone, date_of_birth, blood_group, address, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
            [name, email, hashedPassword, role, phone || null, date_of_birth || null, blood_group || null, address || null]
        );
        return result.insertId;
    }

    /**
     * Update user information
     * @param {number} id - User ID
     * @param {Object} updates - Fields to update (name, email, phone, address, blood_group, etc.)
     * @returns {Promise<boolean>}
     */
    static async update(id, updates) {
        const allowedFields = ['name', 'email', 'phone', 'address', 'date_of_birth', 'blood_group', 'status'];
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
        await db.query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);
        return true;
    }

    /**
     * Update user password
     * @param {number} id - User ID
     * @param {string} newPassword - Plain text new password
     * @returns {Promise<boolean>}
     */
    static async updatePassword(id, newPassword) {
        const hashedPassword = await bcrypt.hash(newPassword, 10);
        await db.query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, id]);
        return true;
    }

    /**
     * Verify user password
     * @param {string} plainPassword - Input password
     * @param {string} hashedPassword - Stored hash
     * @returns {Promise<boolean>}
     */
    static async verifyPassword(plainPassword, hashedPassword) {
        return await bcrypt.compare(plainPassword, hashedPassword);
    }

    /**
     * Authenticate user by email and password
     * @param {string} email - User email
     * @param {string} password - Plain text password
     * @returns {Promise<Object|null>} - User object without password, or null if invalid
     */
    static async authenticate(email, password) {
        const user = await this.findByEmail(email);
        if (!user) return null;
        
        const isValid = await this.verifyPassword(password, user.password);
        if (!isValid) return null;
        
        // Remove password from returned object
        const { password: _, ...userWithoutPassword } = user;
        return userWithoutPassword;
    }

    /**
     * Delete a user (soft delete - set status inactive, or hard delete)
     * @param {number} id - User ID
     * @param {boolean} hardDelete - If true, permanently remove
     * @returns {Promise<boolean>}
     */
    static async delete(id, hardDelete = false) {
        if (hardDelete) {
            await db.query('DELETE FROM users WHERE id = ?', [id]);
        } else {
            await db.query('UPDATE users SET status = "inactive" WHERE id = ?', [id]);
        }
        return true;
    }

    /**
     * Check if email already exists
     * @param {string} email - Email to check
     * @param {number|null} excludeId - User ID to exclude (for updates)
     * @returns {Promise<boolean>}
     */
    static async emailExists(email, excludeId = null) {
        let query = 'SELECT id FROM users WHERE email = ?';
        const params = [email];
        if (excludeId) {
            query += ' AND id != ?';
            params.push(excludeId);
        }
        const result = await db.queryOne(query, params);
        return !!result;
    }

    /**
     * Count users by role
     * @param {string|null} role - 'patient', 'doctor', 'admin', or null for all
     * @returns {Promise<number>}
     */
    static async count(role = null) {
        let query = 'SELECT COUNT(*) as count FROM users';
        const params = [];
        if (role) {
            query += ' WHERE role = ?';
            params.push(role);
        }
        const result = await db.queryOne(query, params);
        return result.count;
    }

    /**
     * Get user with doctor details (if role = doctor)
     * @param {number} id - User ID
     * @returns {Promise<Object|null>}
     */
    static async getDoctorDetails(id) {
        return await db.queryOne(
            `SELECT u.id, u.name, u.email, u.phone, u.address, u.status,
                    d.specialty, d.consultation_fee, d.available_days
             FROM users u
             JOIN doctors d ON u.id = d.user_id
             WHERE u.id = ? AND u.role = 'doctor'`,
            [id]
        );
    }

    /**
     * Get user with patient details (basic info already in users)
     * @param {number} id - User ID
     * @returns {Promise<Object|null>}
     */
    static async getPatientDetails(id) {
        return await this.findById(id);
    }
}

module.exports = User;