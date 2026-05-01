/**
 * HealthCare+ Doctor Controller
 * Business logic for doctor listing, details, availability, and profile updates
 */

const db = require('../config/db');

/**
 * Get all active doctors (public/authenticated)
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.getDoctors = async (req, res) => {
    const { specialty, date } = req.query;

    try {
        let query = `
            SELECT u.id, u.name, u.email, u.phone, u.address, u.status,
                   d.specialty, d.consultation_fee, d.available_days
            FROM users u
            JOIN doctors d ON u.id = d.user_id
            WHERE u.role = 'doctor' AND u.status = 'active'
        `;
        const params = [];

        if (specialty) {
            query += ` AND d.specialty LIKE ?`;
            params.push(`%${specialty}%`);
        }

        query += ` ORDER BY u.name`;

        const doctors = await db.query(query, params);
        res.json({ doctors });
    } catch (error) {
        console.error('Error fetching doctors:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

/**
 * Get detailed information about a specific doctor
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.getDoctorById = async (req, res) => {
    const doctorId = req.params.id;

    try {
        const doctor = await db.queryOne(
            `SELECT u.id, u.name, u.email, u.phone, u.address, u.status,
                    d.specialty, d.consultation_fee, d.available_days
             FROM users u
             JOIN doctors d ON u.id = d.user_id
             WHERE u.id = ? AND u.role = 'doctor'`,
            [doctorId]
        );

        if (!doctor) {
            return res.status(404).json({ error: 'Doctor not found' });
        }

        // Get upcoming appointments count
        const [appointmentCount] = await db.query(
            `SELECT COUNT(*) as count FROM appointments 
             WHERE doctor_id = ? AND appointment_date >= CURDATE() AND status NOT IN ('cancelled', 'completed')`,
            [doctorId]
        );
        doctor.upcoming_appointments = appointmentCount.count;

        res.json({ doctor });
    } catch (error) {
        console.error('Error fetching doctor details:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

/**
 * Get available time slots for a doctor on a given date
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.getAvailableSlots = async (req, res) => {
    const doctorId = req.params.id;
    const { date } = req.query;

    if (!date) {
        return res.status(400).json({ error: 'Date is required (YYYY-MM-DD)' });
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD' });
    }

    try {
        // Check if doctor exists and is active
        const doctor = await db.queryOne(
            'SELECT d.available_days, u.status FROM doctors d JOIN users u ON d.user_id = u.id WHERE u.id = ?',
            [doctorId]
        );
        if (!doctor || doctor.status !== 'active') {
            return res.status(404).json({ error: 'Doctor not found or inactive' });
        }

        // Define standard time slots (could be customized per doctor)
        const allTimeSlots = ['9:00 AM', '10:00 AM', '11:00 AM', '2:00 PM', '3:00 PM', '4:00 PM'];
        
        // Get already booked slots for this doctor on the given date
        const bookedSlotsRes = await db.query(
            `SELECT time_slot FROM appointments 
             WHERE doctor_id = ? AND appointment_date = ? AND status NOT IN ('cancelled', 'completed')`,
            [doctorId, date]
        );
        const bookedSlots = bookedSlotsRes.map(row => row.time_slot);
        
        const availableSlots = allTimeSlots.filter(slot => !bookedSlots.includes(slot));
        
        res.json({ slots: availableSlots });
    } catch (error) {
        console.error('Error fetching time slots:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

/**
 * Update doctor's own profile (or admin can update any)
 * Expects req.user with role and id
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.updateDoctorProfile = async (req, res) => {
    const userId = req.user.id;
    const role = req.user.role;
    let targetDoctorId = userId; // default to self

    // Admin can specify a doctorId to update
    if (role === 'admin' && req.body.doctorId) {
        targetDoctorId = req.body.doctorId;
    } else if (role !== 'doctor' && role !== 'admin') {
        return res.status(403).json({ error: 'Only doctors or admins can update doctor profiles' });
    }

    const { name, email, phone, address, specialty, consultation_fee, available_days, status } = req.body;

    try {
        // Verify target user exists and is a doctor
        const targetUser = await db.queryOne('SELECT role FROM users WHERE id = ?', [targetDoctorId]);
        if (!targetUser || targetUser.role !== 'doctor') {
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
        // Admin can update status
        if (role === 'admin' && status) {
            userUpdates.push('status = ?');
            userParams.push(status);
        }
        if (userUpdates.length > 0) {
            userParams.push(targetDoctorId);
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
            docParams.push(targetDoctorId);
            await db.query(`UPDATE doctors SET ${docUpdates.join(', ')} WHERE user_id = ?`, docParams);
        }

        res.json({ message: 'Doctor profile updated successfully' });
    } catch (error) {
        console.error('Error updating doctor profile:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

/**
 * Get a doctor's appointments (doctor or admin only)
 * Query: status, date, limit
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.getDoctorAppointments = async (req, res) => {
    const doctorId = req.params.id;
    const userId = req.user.id;
    const role = req.user.role;
    const { status, date, limit } = req.query;

    // Authorization: doctor accessing own schedule or admin
    if (role !== 'admin' && (role !== 'doctor' || parseInt(doctorId) !== userId)) {
        return res.status(403).json({ error: 'Not authorized to view these appointments' });
    }

    try {
        let query = `
            SELECT a.*, 
                   p.name as patient_name, p.phone as patient_phone, p.email as patient_email
            FROM appointments a
            JOIN users p ON a.patient_id = p.id
            WHERE a.doctor_id = ?
        `;
        const params = [doctorId];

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
        console.error('Error fetching doctor appointments:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};