/**
 * HealthCare+ Appointments Module
 * Handles appointment booking, fetching, cancelling, rescheduling, and status updates
 * Uses the auth.js module for authenticated API requests
 */

// API endpoints
const APPOINTMENTS_API = '/appointments';
const DOCTORS_API = '/doctors';

/**
 * Fetch all appointments for the current user (patient or doctor)
 * @param {object} filters - Optional filters (status, date, doctorId, patientId)
 * @returns {Promise<Array>}
 */
async function fetchAppointments(filters = {}) {
    try {
        let url = APPOINTMENTS_API;
        const queryParams = new URLSearchParams();
        
        if (filters.status) queryParams.append('status', filters.status);
        if (filters.date) queryParams.append('date', filters.date);
        if (filters.doctorId) queryParams.append('doctorId', filters.doctorId);
        if (filters.patientId) queryParams.append('patientId', filters.patientId);
        
        if (queryParams.toString()) {
            url += `?${queryParams.toString()}`;
        }
        
        const response = await window.auth.apiRequest(url);
        const data = await response.json();
        return data.appointments || [];
    } catch (error) {
        console.error('Error fetching appointments:', error);
        throw error;
    }
}

/**
 * Fetch a single appointment by ID
 * @param {number|string} appointmentId
 * @returns {Promise<object>}
 */
async function fetchAppointmentById(appointmentId) {
    try {
        const response = await window.auth.apiRequest(`${APPOINTMENTS_API}/${appointmentId}`);
        const data = await response.json();
        return data.appointment;
    } catch (error) {
        console.error('Error fetching appointment:', error);
        throw error;
    }
}

/**
 * Book a new appointment
 * @param {object} appointmentData - { doctorId, appointmentDate, timeSlot, reason, notes }
 * @returns {Promise<object>}
 */
async function bookAppointment(appointmentData) {
    try {
        const response = await window.auth.apiRequest(APPOINTMENTS_API, {
            method: 'POST',
            body: JSON.stringify(appointmentData)
        });
        
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || 'Booking failed');
        }
        return data.appointment;
    } catch (error) {
        console.error('Error booking appointment:', error);
        throw error;
    }
}

/**
 * Cancel an appointment
 * @param {number|string} appointmentId
 * @returns {Promise<object>}
 */
async function cancelAppointment(appointmentId) {
    try {
        const response = await window.auth.apiRequest(`${APPOINTMENTS_API}/${appointmentId}/cancel`, {
            method: 'PUT'
        });
        
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || 'Cancellation failed');
        }
        return data;
    } catch (error) {
        console.error('Error cancelling appointment:', error);
        throw error;
    }
}

/**
 * Reschedule an appointment
 * @param {number|string} appointmentId
 * @param {object} newDetails - { appointmentDate, timeSlot }
 * @returns {Promise<object>}
 */
async function rescheduleAppointment(appointmentId, newDetails) {
    try {
        const response = await window.auth.apiRequest(`${APPOINTMENTS_API}/${appointmentId}/reschedule`, {
            method: 'PUT',
            body: JSON.stringify(newDetails)
        });
        
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || 'Rescheduling failed');
        }
        return data.appointment;
    } catch (error) {
        console.error('Error rescheduling appointment:', error);
        throw error;
    }
}

/**
 * Update appointment status (doctor only)
 * @param {number|string} appointmentId
 * @param {string} status - 'confirmed', 'completed', 'cancelled'
 * @returns {Promise<object>}
 */
async function updateAppointmentStatus(appointmentId, status) {
    try {
        const response = await window.auth.apiRequest(`${APPOINTMENTS_API}/${appointmentId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status })
        });
        
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || 'Status update failed');
        }
        return data.appointment;
    } catch (error) {
        console.error('Error updating appointment status:', error);
        throw error;
    }
}

/**
 * Fetch available doctors (for patient booking)
 * @param {object} filters - { specialty, date }
 * @returns {Promise<Array>}
 */
async function fetchAvailableDoctors(filters = {}) {
    try {
        let url = DOCTORS_API;
        const queryParams = new URLSearchParams();
        
        if (filters.specialty) queryParams.append('specialty', filters.specialty);
        if (filters.date) queryParams.append('date', filters.date);
        
        if (queryParams.toString()) {
            url += `?${queryParams.toString()}`;
        }
        
        const response = await window.auth.apiRequest(url);
        const data = await response.json();
        return data.doctors || [];
    } catch (error) {
        console.error('Error fetching doctors:', error);
        throw error;
    }
}

/**
 * Get available time slots for a doctor on a given date
 * @param {number|string} doctorId
 * @param {string} date - YYYY-MM-DD
 * @returns {Promise<Array>}
 */
async function fetchAvailableTimeSlots(doctorId, date) {
    try {
        const response = await window.auth.apiRequest(`${DOCTORS_API}/${doctorId}/slots?date=${date}`);
        const data = await response.json();
        return data.slots || [];
    } catch (error) {
        console.error('Error fetching time slots:', error);
        throw error;
    }
}

/**
 * Helper: Format appointment data for display
 * @param {object} appointment
 * @returns {object} Formatted appointment
 */
function formatAppointmentForDisplay(appointment) {
    return {
        ...appointment,
        formattedDate: new Date(appointment.appointment_date || appointment.date).toLocaleDateString('en-US', {
            weekday: 'short',
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        }),
        statusClass: getStatusClass(appointment.status),
        statusText: appointment.status.charAt(0).toUpperCase() + appointment.status.slice(1)
    };
}

/**
 * Get CSS class for status badge
 * @param {string} status
 * @returns {string}
 */
function getStatusClass(status) {
    const classes = {
        'pending': 'status-pending',
        'confirmed': 'status-confirmed',
        'completed': 'status-completed',
        'cancelled': 'status-cancelled'
    };
    return classes[status] || 'status-pending';
}

/**
 * Render appointments list into a container
 * @param {Array} appointments - List of appointments
 * @param {string} containerId - HTML element ID
 * @param {object} callbacks - { onCancel, onReschedule, onComplete, onViewDetails }
 */
function renderAppointmentsList(appointments, containerId, callbacks = {}) {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    if (!appointments || appointments.length === 0) {
        container.innerHTML = '<div class="empty-state">No appointments found.</div>';
        return;
    }
    
    const html = appointments.map(app => {
        const formatted = formatAppointmentForDisplay(app);
        let actionsHtml = '';
        
        // Add action buttons based on status and callbacks
        if (app.status === 'pending' || app.status === 'confirmed') {
            if (callbacks.onCancel) {
                actionsHtml += `<button class="btn-outline btn-sm" data-id="${app.id}" data-action="cancel">Cancel</button>`;
            }
            if (callbacks.onReschedule) {
                actionsHtml += `<button class="btn-outline btn-sm" data-id="${app.id}" data-action="reschedule">Reschedule</button>`;
            }
            if (callbacks.onComplete && window.auth.getUserRole() === 'doctor') {
                actionsHtml += `<button class="btn-primary btn-sm" data-id="${app.id}" data-action="complete">Complete</button>`;
            }
        }
        
        if (callbacks.onViewDetails) {
            actionsHtml += `<button class="btn-outline btn-sm" data-id="${app.id}" data-action="details">Details</button>`;
        }
        
        return `
            <div class="appointment-item" data-id="${app.id}">
                <div class="appointment-info">
                    <h4>${app.doctor_name || app.patient_name || 'Appointment'}</h4>
                    <div class="appointment-meta">
                        <span>📅 ${formatted.formattedDate}</span>
                        <span>⏰ ${app.time_slot || app.time}</span>
                        <span class="badge ${formatted.statusClass}">${formatted.statusText}</span>
                    </div>
                    ${app.reason ? `<p class="appointment-reason">Reason: ${app.reason}</p>` : ''}
                </div>
                <div class="appointment-actions">
                    ${actionsHtml}
                </div>
            </div>
        `;
    }).join('');
    
    container.innerHTML = html;
    
    // Attach event listeners to buttons
    container.querySelectorAll('[data-action]').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const action = btn.dataset.action;
            const id = parseInt(btn.dataset.id);
            
            switch (action) {
                case 'cancel':
                    if (callbacks.onCancel) await callbacks.onCancel(id);
                    break;
                case 'reschedule':
                    if (callbacks.onReschedule) callbacks.onReschedule(id);
                    break;
                case 'complete':
                    if (callbacks.onComplete) await callbacks.onComplete(id);
                    break;
                case 'details':
                    if (callbacks.onViewDetails) callbacks.onViewDetails(id);
                    break;
            }
        });
    });
}

// Export for global use
window.appointments = {
    fetchAppointments,
    fetchAppointmentById,
    bookAppointment,
    cancelAppointment,
    rescheduleAppointment,
    updateAppointmentStatus,
    fetchAvailableDoctors,
    fetchAvailableTimeSlots,
    formatAppointmentForDisplay,
    renderAppointmentsList
};
fetch('http://localhost:5000/appointments')
  .then(response => response.json())
  .then(data => {
    console.log(data);
  });