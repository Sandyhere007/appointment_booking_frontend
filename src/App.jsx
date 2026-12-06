import { useCallback, useEffect, useState } from 'react';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

async function api(path, token, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || 'Request failed');
  return data;
}

function formatTime(value) {
  return new Date(value).toLocaleString();
}

function AuthForms({ token, onLogin, onMessage }) {
  async function submit(event, path, fields) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(fields.map((field) => [field, form.get(field)]));

    try {
      onLogin(await api(path, token, {
        method: 'POST',
        body: JSON.stringify(body)
      }));
    } catch (error) {
      onMessage(error.message);
    }
  }

  return (
    <section className="panel auth-grid">
      <form onSubmit={(event) => submit(event, '/api/auth/login', ['email', 'password'])}>
        <h2>Login</h2>
        <label htmlFor="loginEmail">Email</label>
        <input id="loginEmail" name="email" type="email" defaultValue="client@example.com" required />
        <label htmlFor="loginPassword">Password</label>
        <input id="loginPassword" name="password" type="password" defaultValue="client123" required />
        <button type="submit">Login</button>
      </form>

      <form onSubmit={(event) => submit(event, '/api/auth/register', ['name', 'email', 'password'])}>
        <h2>Create account</h2>
        <label htmlFor="registerName">Name</label>
        <input id="registerName" name="name" required />
        <label htmlFor="registerEmail">Email</label>
        <input id="registerEmail" name="email" type="email" required />
        <label htmlFor="registerPassword">Password</label>
        <input id="registerPassword" name="password" type="password" minLength="6" required />
        <button type="submit">Register</button>
      </form>
    </section>
  );
}

function Card({ children }) {
  return <article className="card">{children}</article>;
}

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('booking_token') || '');
  const [user, setUser] = useState(null);
  const [services, setServices] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [availability, setAvailability] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const notify = useCallback((text) => {
    setMessage(text);
    window.setTimeout(() => setMessage(''), 3500);
  }, []);

  const refreshAvailability = useCallback(async () => {
    setAvailability(await api('/api/availability', token));
  }, [token]);

  const refreshBookings = useCallback(async () => {
    setBookings(await api('/api/bookings', token));
  }, [token]);

  const loadDashboard = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [serviceData, doctorData, availabilityData, bookingData] = await Promise.all([
        api('/api/services', token),
        api('/api/doctors', token),
        api('/api/availability', token),
        api('/api/bookings', token)
      ]);
      setServices(serviceData);
      setDoctors(doctorData);
      setAvailability(availabilityData);
      setBookings(bookingData);
    } catch (error) {
      notify(error.message);
    } finally {
      setLoading(false);
    }
  }, [notify, token, user]);

  useEffect(() => {
    if (!token) {
      setUser(null);
      return;
    }

    let active = true;
    api('/api/auth/me', token)
      .then((currentUser) => {
        if (active) setUser(currentUser);
      })
      .catch(() => {
        if (!active) return;
        localStorage.removeItem('booking_token');
        setToken('');
        setUser(null);
      });

    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  function login(data) {
    localStorage.setItem('booking_token', data.token);
    setToken(data.token);
    setUser(data.user);
  }

  function logout() {
    localStorage.removeItem('booking_token');
    setToken('');
    setUser(null);
    setServices([]);
    setDoctors([]);
    setAvailability([]);
    setBookings([]);
  }

  async function submitBooking(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await api('/api/bookings', token, {
        method: 'POST',
        body: JSON.stringify({
          doctor_id: Number(form.get('doctor_id')),
          service_id: Number(form.get('service_id')),
          start_time: new Date(form.get('start_time')).toISOString(),
          note: form.get('note')
        })
      });
      notify('Booking request created');
      formElement.reset();
      await refreshBookings();
    } catch (error) {
      notify(error.message);
    }
  }

  async function submitAvailability(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await api('/api/availability', token, {
        method: 'POST',
        body: JSON.stringify({
          start_time: new Date(form.get('start_time')).toISOString(),
          end_time: new Date(form.get('end_time')).toISOString()
        })
      });
      notify('Availability added');
      formElement.reset();
      await refreshAvailability();
    } catch (error) {
      notify(error.message);
    }
  }

  async function updateBooking(bookingId, status) {
    try {
      await api(`/api/bookings/${bookingId}/status`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      notify('Booking updated');
      await refreshBookings();
    } catch (error) {
      notify(error.message);
    }
  }

  function chooseSlot(slot) {
    const doctor = document.getElementById('bookingDoctor');
    const start = document.getElementById('bookingStart');
    if (!doctor || !start) return;
    doctor.value = String(slot.doctor_id);
    start.value = slot.start_time.slice(0, 16);
    start.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <>
      <header>
        <div>
          <p className="eyebrow">Appointment platform</p>
          <h1>Book a doctor</h1>
          <p className="subtitle">Choose a service, check availability and send a booking request.</p>
        </div>
        {user && <button className="secondary logout-button" onClick={logout}>Log out</button>}
      </header>

      <main>
        {!user ? (
          <AuthForms token={token} onLogin={login} onMessage={notify} />
        ) : (
          <section>
            <div className="dashboard-head">
              <div>
                <p className="eyebrow">Dashboard</p>
                <h2>Welcome, {user.name}</h2>
              </div>
              <button className="secondary refresh-button" onClick={loadDashboard} disabled={loading}>
                {loading ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>

            <div className="grid">
              <section className="panel">
                <h2>Services</h2>
                <div className="cards">
                  {services.map((service) => (
                    <Card key={service.id}>
                      <h3>{service.name}</h3>
                      <p>{service.description}</p>
                      <p>{service.duration_minutes} minutes · €{(service.price_cents / 100).toFixed(2)}</p>
                    </Card>
                  ))}
                </div>
              </section>

              <section className="panel">
                <h2>Doctors</h2>
                <div className="cards">
                  {doctors.map((doctor) => (
                    <Card key={doctor.id}>
                      <h3>{doctor.name}</h3>
                      <p>{doctor.bio}</p>
                      <p>{doctor.service_ids.length} services</p>
                    </Card>
                  ))}
                </div>
              </section>
            </div>

            <section className="panel">
              <h2>Available slots</h2>
              <div className="cards">
                {availability.length === 0 ? <p>No available slots.</p> : availability.map((slot) => (
                  <Card key={slot.id}>
                    <h3>{formatTime(slot.start_time)}</h3>
                    <p>Until {formatTime(slot.end_time)}</p>
                    {user.role === 'client' && (
                      <button onClick={() => chooseSlot(slot)}>Choose this slot</button>
                    )}
                  </Card>
                ))}
              </div>
            </section>

            {user.role === 'client' && (
              <section className="panel">
                <h2>New booking</h2>
                <form className="booking-form" onSubmit={submitBooking}>
                  <label htmlFor="bookingDoctor">Doctor</label>
                  <select id="bookingDoctor" name="doctor_id" required>
                    {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}
                  </select>
                  <label htmlFor="bookingService">Service</label>
                  <select id="bookingService" name="service_id" required>
                    {services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
                  </select>
                  <label htmlFor="bookingStart">Start time</label>
                  <input id="bookingStart" name="start_time" type="datetime-local" required />
                  <label htmlFor="bookingNote">Note</label>
                  <textarea id="bookingNote" name="note" rows="3" />
                  <button type="submit">Send booking request</button>
                </form>
              </section>
            )}

            {user.role === 'doctor' && (
              <section className="panel">
                <h2>Add availability</h2>
                <form className="booking-form" onSubmit={submitAvailability}>
                  <label htmlFor="availabilityStart">Start time</label>
                  <input id="availabilityStart" name="start_time" type="datetime-local" required />
                  <label htmlFor="availabilityEnd">End time</label>
                  <input id="availabilityEnd" name="end_time" type="datetime-local" required />
                  <button type="submit">Add time slot</button>
                </form>
              </section>
            )}

            <section className="panel">
              <h2>My bookings</h2>
              <div className="cards">
                {bookings.length === 0 ? <p>No bookings yet.</p> : bookings.map((booking) => (
                  <Card key={booking.id}>
                    <h3>{booking.service_name}</h3>
                    <p>{booking.doctor_name} · {formatTime(booking.start_time)}</p>
                    <p>{booking.note || 'No note'}</p>
                    <span className="status">{booking.status}</span>
                    {user.role === 'client' && ['pending', 'confirmed'].includes(booking.status) && (
                      <button className="booking-action" onClick={() => updateBooking(booking.id, 'cancelled')}>Cancel</button>
                    )}
                    {user.role === 'doctor' && booking.status === 'pending' && (
                      <div className="action-row">
                        <button onClick={() => updateBooking(booking.id, 'confirmed')}>Confirm</button>
                        <button className="secondary" onClick={() => updateBooking(booking.id, 'rejected')}>Reject</button>
                      </div>
                    )}
                  </Card>
                ))}
              </div>
            </section>
          </section>
        )}

        {message && <p className="message" role="status">{message}</p>}
      </main>
    </>
  );
}
