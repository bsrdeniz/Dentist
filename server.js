require('dotenv').config();
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const path = require('node:path');
const swaggerUi = require('swagger-ui-express');
const swaggerDocument = require('./swagger');
const { db, initDatabase } = require('./database');

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'dis-klinigi-gizli-anahtar-2026';
const CLINIC_ADMIN_EMAIL = process.env.CLINIC_ADMIN_EMAIL || 'klinik@dis.com';
const CLINIC_ADMIN_PASS = process.env.CLINIC_ADMIN_PASS || '123456';

// Veritabanını başlat
initDatabase();

// Bölüm 6: Güvenli CORS ve Hız Sınırlama (Rate Limiting)
app.use(cors());
app.use(express.json());

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 dakika
  max: 500, // IP başına 500 istek
  message: { error: 'Çok fazla istek gönderildi, lütfen biraz bekleyin.', code: 429 }
});
app.use('/api/', apiLimiter);

// Bölüm 4: Standartlaştırılmış Hata Yanıt Yardımcısı ({ error: string, code: number })
function sendError(res, statusCode, message) {
  return res.status(statusCode).json({ error: message, code: statusCode });
}

// Bölüm 4: Swagger / OpenAPI Dokümantasyonu
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// Android Emülatör veya Mobil Cihaz Algılama (/mobil rotası)
app.get('/mobil', (req, res) => {
  res.sendFile(path.join(__dirname, '../web/mobil.html'));
});

app.get('/', (req, res, next) => {
  const ua = (req.headers['user-agent'] || '').toLowerCase();
  if ((ua.includes('android') || req.query.mobile === '1') && req.query.desktop !== '1') {
    return res.sendFile(path.join(__dirname, '../web/mobil.html'));
  }
  next();
});

// Web Arayüzünü Statik Olarak Sun
app.use(express.static(path.join(__dirname, '../web')));

// ============================================================================
// 1. KİMLİK DOĞRULAMA (TEKİL KLİNİK / DOKTOR ADMİN GİRİŞİ)
// ============================================================================
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return sendError(res, 400, 'E-posta ve şifre alanları zorunludur.');
  }

  const cleanEmail = email.trim().toLowerCase();

  // Doktorlar: ...@dentist.com (klinik ortak şifresi ile) -> Klinik Paneli
  if (cleanEmail.endsWith('@dentist.com') || cleanEmail === CLINIC_ADMIN_EMAIL.toLowerCase()) {
    if (password !== CLINIC_ADMIN_PASS) {
      return sendError(res, 401, 'Klinik şifresi hatalı!');
    }
    const token = jwt.sign({ role: 'CLINIC_ADMIN', email: cleanEmail }, JWT_SECRET, { expiresIn: '24h' });
    return res.json({ token, user: { role: 'CLINIC_ADMIN', email: cleanEmail, name: 'Klinik / Doktor' } });
  }

  // Hastalar: normal e-posta (gmail vb.) -> Hasta Paneli
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || password.length < 4) {
    return sendError(res, 400, 'Geçerli bir e-posta ve en az 4 karakterli şifre giriniz.');
  }
  const token = jwt.sign({ role: 'PATIENT', email: cleanEmail }, JWT_SECRET, { expiresIn: '24h' });
  return res.json({ token, user: { role: 'PATIENT', email: cleanEmail, name: 'Hasta' } });
});

// ============================================================================
// 2. DOKTOR LİSTESİ & RANDEVU SAATLERİNİ AYARLAMA
// ============================================================================

// Tüm doktorları çalışma saatleriyle birlikte getir
app.get('/api/doctors', (req, res) => {
  try {
    const doctors = db.prepare('SELECT * FROM doctors WHERE is_active = 1 ORDER BY id ASC').all();
    const getHours = db.prepare(
      'SELECT id, time_slot, is_available FROM working_hours WHERE doctor_id = ? ORDER BY time_slot ASC'
    );

    const result = doctors.map((doc) => ({
      ...doc,
      working_hours: getHours.all(doc.id).map((h) => ({
        ...h,
        is_available: Boolean(h.is_available)
      }))
    }));
    res.json(result);
  } catch (err) {
    sendError(res, 500, 'Doktor listesi alınırken hata oluştu: ' + err.message);
  }
});

// Yeni doktor ekle ve varsayılan randevu saatlerini tanımla
app.post('/api/doctors', (req, res) => {
  try {
    const { title, full_name, specialty, phone } = req.body || {};
    if (!full_name || !specialty) {
      return sendError(res, 400, 'Doktor adı soyadı ve uzmanlık alanı zorunludur.');
    }

    const insertDoc = db.prepare(
      'INSERT INTO doctors (full_name, title, specialty, phone, is_active) VALUES (?, ?, ?, ?, 1)'
    );
    const info = insertDoc.run(
      full_name.trim(),
      (title || 'Dt.').trim(),
      specialty.trim(),
      (phone || '').trim()
    );
    const doctorId = Number(info.lastInsertRowid);

    const defaultSlots = ['09:00', '10:00', '11:00', '13:30', '14:30', '15:30', '16:30'];
    const insertSlot = db.prepare(
      'INSERT INTO working_hours (doctor_id, time_slot, is_available) VALUES (?, ?, 1)'
    );
    for (const slot of defaultSlots) {
      insertSlot.run(doctorId, slot);
    }

    const newDoc = db.prepare('SELECT * FROM doctors WHERE id = ?').get(doctorId);
    res.status(201).json(newDoc);
  } catch (err) {
    sendError(res, 500, 'Doktor eklenirken hata oluştu: ' + err.message);
  }
});

// Doktor sil / pasife al
app.delete('/api/doctors/:id', (req, res) => {
  try {
    const doctorId = Number(req.params.id);
    db.prepare('DELETE FROM doctors WHERE id = ?').run(doctorId);
    res.json({ message: 'Doktor kaydı silindi.' });
  } catch (err) {
    sendError(res, 500, 'Doktor silinemedi: ' + err.message);
  }
});

// Belirli bir doktorun çalışma saatlerini ve seçilen tarihteki randevu doluluğunu getir
app.get('/api/doctors/:id/hours', (req, res) => {
  try {
    const doctorId = Number(req.params.id);
    const date = req.query.date || new Date().toISOString().split('T')[0];

    const hours = db
      .prepare('SELECT id, time_slot, is_available FROM working_hours WHERE doctor_id = ? ORDER BY time_slot ASC')
      .all(doctorId);

    // O tarihte o doktora ait AKTIF randevuları bul
    const bookedRows = db
      .prepare(
        "SELECT appointment_time FROM appointments WHERE doctor_id = ? AND appointment_date = ? AND status = 'AKTIF'"
      )
      .all(doctorId, date);
    const bookedTimes = new Set(bookedRows.map((r) => r.appointment_time));

    const slots = hours.map((h) => ({
      id: h.id,
      time_slot: h.time_slot,
      is_available: Boolean(h.is_available),
      is_booked: bookedTimes.has(h.time_slot),
      can_book: Boolean(h.is_available) && !bookedTimes.has(h.time_slot)
    }));

    res.json({ doctor_id: doctorId, date, slots });
  } catch (err) {
    sendError(res, 500, 'Randevu saatleri alınamadı: ' + err.message);
  }
});

// Doktorun randevu saatini aç/kapat veya yeni saat ekle
app.put('/api/doctors/:id/hours', (req, res) => {
  try {
    const doctorId = Number(req.params.id);
    const { time_slot, is_available } = req.body || {};

    if (!time_slot || !/^\d{2}:\d{2}$/.test(time_slot.trim())) {
      return sendError(res, 400, 'Geçerli bir saat formatı giriniz (Örn: 09:00 veya 14:30).');
    }

    const cleanSlot = time_slot.trim();
    const availInt = is_available ? 1 : 0;

    const existing = db
      .prepare('SELECT id FROM working_hours WHERE doctor_id = ? AND time_slot = ?')
      .get(doctorId, cleanSlot);

    if (existing) {
      db.prepare('UPDATE working_hours SET is_available = ? WHERE id = ?').run(availInt, existing.id);
    } else {
      db.prepare('INSERT INTO working_hours (doctor_id, time_slot, is_available) VALUES (?, ?, ?)').run(
        doctorId,
        cleanSlot,
        availInt
      );
    }

    const updatedHours = db
      .prepare('SELECT id, time_slot, is_available FROM working_hours WHERE doctor_id = ? ORDER BY time_slot ASC')
      .all(doctorId)
      .map((h) => ({ ...h, is_available: Boolean(h.is_available) }));

    res.json({ doctor_id: doctorId, working_hours: updatedHours });
  } catch (err) {
    sendError(res, 500, 'Randevu saati güncellenemedi: ' + err.message);
  }
});

// ============================================================================
// 3. HASTA KAYIT SİSTEMİ
// ============================================================================

app.get('/api/patients', (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    let patients;
    if (search) {
      const like = `%${search}%`;
      patients = db
        .prepare(
          'SELECT * FROM patients WHERE full_name LIKE ? OR phone LIKE ? OR tc_no LIKE ? ORDER BY id DESC'
        )
        .all(like, like, like);
    } else {
      patients = db.prepare('SELECT * FROM patients ORDER BY id DESC').all();
    }
    res.json(patients);
  } catch (err) {
    sendError(res, 500, 'Hasta listesi alınamadı: ' + err.message);
  }
});

app.post('/api/patients', (req, res) => {
  try {
    const { full_name, tc_no, phone, email } = req.body || {};
    if (!full_name || !phone) {
      return sendError(res, 400, 'Hasta adı soyadı ve telefon numarası zorunludur.');
    }

    const insert = db.prepare(
      'INSERT INTO patients (full_name, tc_no, phone, email) VALUES (?, ?, ?, ?)'
    );
    const info = insert.run(
      full_name.trim(),
      (tc_no || '').trim(),
      phone.trim(),
      (email || '').trim()
    );
    const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).json(patient);
  } catch (err) {
    sendError(res, 500, 'Hasta kaydı oluşturulamadı: ' + err.message);
  }
});

// ============================================================================
// 4. RANDEVU OLUŞTURMA, TAKİP VE İPTAL SİSTEMİ
// ============================================================================

app.get('/api/appointments', (req, res) => {
  try {
    const { phone, doctor_id, date, status } = req.query;
    let query = `
      SELECT 
        a.id,
        a.doctor_id,
        a.patient_id,
        a.appointment_date,
        a.appointment_time,
        a.status,
        a.notes,
        a.created_at,
        d.full_name AS doctor_name,
        d.title AS doctor_title,
        d.specialty AS doctor_specialty,
        p.full_name AS patient_name,
        p.phone AS patient_phone,
        p.tc_no AS patient_tc
      FROM appointments a
      JOIN doctors d ON a.doctor_id = d.id
      JOIN patients p ON a.patient_id = p.id
      WHERE 1=1
    `;
    const params = [];

    if (phone) {
      query += ' AND (p.phone LIKE ? OR p.full_name LIKE ? OR p.tc_no LIKE ?)';
      const like = `%${phone.trim()}%`;
      params.push(like, like, like);
    }
    if (doctor_id) {
      query += ' AND a.doctor_id = ?';
      params.push(Number(doctor_id));
    }
    if (date) {
      query += ' AND a.appointment_date = ?';
      params.push(date.trim());
    }
    if (status) {
      query += ' AND a.status = ?';
      params.push(status.trim());
    }

    query += ' ORDER BY a.appointment_date DESC, a.appointment_time ASC, a.id DESC';
    const rows = db.prepare(query).all(...params);
    res.json(rows);
  } catch (err) {
    sendError(res, 500, 'Randevular listelenemedi: ' + err.message);
  }
});

// Yeni Randevu Oluştur (Hem Kayıtlı Hasta ID ile hem de Hızlı Hasta Bilgisi ile çalışır)
app.post('/api/appointments', (req, res) => {
  try {
    const {
      doctor_id,
      patient_id,
      patient_name,
      patient_phone,
      patient_tc,
      patient_email,
      appointment_date,
      appointment_time,
      notes
    } = req.body || {};

    if (!doctor_id || !appointment_date || !appointment_time) {
      return sendError(res, 400, 'Doktor, randevu tarihi ve randevu saati seçilmelidir.');
    }

    const docId = Number(doctor_id);

    // 1. Doktorun bu saati açık mı kontrol et
    const slotRow = db
      .prepare('SELECT is_available FROM working_hours WHERE doctor_id = ? AND time_slot = ?')
      .get(docId, appointment_time);

    if (!slotRow || !slotRow.is_available) {
      return sendError(res, 400, 'Seçilen saatte doktorun randevu kabulü kapalıdır.');
    }

    // 2. O tarih ve saatte aktif başka bir randevu var mı kontrol et (Çakışma Önleme)
    const conflict = db
      .prepare(
        "SELECT id FROM appointments WHERE doctor_id = ? AND appointment_date = ? AND appointment_time = ? AND status = 'AKTIF'"
      )
      .get(docId, appointment_date, appointment_time);

    if (conflict) {
      return sendError(res, 400, 'Bu doktorun seçilen tarih ve saatteki randevusu doludur.');
    }

    // 3. Hasta ID varsa kullan, yoksa telefon numarasıyla bul veya yeni hasta kaydı aç
    let finalPatientId = patient_id ? Number(patient_id) : null;

    if (!finalPatientId) {
      if (!patient_name || !patient_phone) {
        return sendError(res, 400, 'Hasta adı soyadı ve telefon numarası girilmelidir.');
      }
      const existingPatient = db
        .prepare('SELECT id FROM patients WHERE phone = ?')
        .get(patient_phone.trim());

      if (existingPatient) {
        finalPatientId = existingPatient.id;
      } else {
        const pInfo = db
          .prepare('INSERT INTO patients (full_name, tc_no, phone, email) VALUES (?, ?, ?, ?)')
          .run(
            patient_name.trim(),
            (patient_tc || '').trim(),
            patient_phone.trim(),
            (patient_email || '').trim()
          );
        finalPatientId = Number(pInfo.lastInsertRowid);
      }
    }

    // 4. Randevuyu oluştur
    const insertAppt = db.prepare(
      "INSERT INTO appointments (doctor_id, patient_id, appointment_date, appointment_time, status, notes) VALUES (?, ?, ?, ?, 'AKTIF', ?)"
    );
    const apptInfo = insertAppt.run(
      docId,
      finalPatientId,
      appointment_date.trim(),
      appointment_time.trim(),
      (notes || '').trim()
    );

    const created = db
      .prepare(
        `SELECT a.*, d.full_name AS doctor_name, d.title AS doctor_title, d.specialty AS doctor_specialty,
                p.full_name AS patient_name, p.phone AS patient_phone
         FROM appointments a
         JOIN doctors d ON a.doctor_id = d.id
         JOIN patients p ON a.patient_id = p.id
         WHERE a.id = ?`
      )
      .get(Number(apptInfo.lastInsertRowid));

    res.status(201).json(created);
  } catch (err) {
    sendError(res, 500, 'Randevu oluşturulurken hata oluştu: ' + err.message);
  }
});

// Randevu İptali (Hasta Paneli veya Admin Paneli)
app.patch('/api/appointments/:id/cancel', (req, res) => {
  try {
    const apptId = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM appointments WHERE id = ?').get(apptId);
    if (!existing) {
      return sendError(res, 404, 'Randevu bulunamadı.');
    }

    db.prepare("UPDATE appointments SET status = 'IPTAL' WHERE id = ?").run(apptId);
    const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(apptId);
    res.json({ message: 'Randevu başarıyla iptal edildi.', appointment: updated });
  } catch (err) {
    sendError(res, 500, 'Randevu iptal edilemedi: ' + err.message);
  }
});

// Randevu Durumu Güncelleme (Klinik Admin Paneli: AKTIF | TAMAMLANDI | IPTAL)
app.patch('/api/appointments/:id/status', (req, res) => {
  try {
    const apptId = Number(req.params.id);
    const { status } = req.body || {};
    const validStatuses = ['AKTIF', 'TAMAMLANDI', 'IPTAL'];
    if (!validStatuses.includes(status)) {
      return sendError(res, 400, 'Geçersiz randevu durumu. (AKTIF, TAMAMLANDI veya IPTAL olmalıdır)');
    }

    db.prepare('UPDATE appointments SET status = ? WHERE id = ?').run(status, apptId);
    const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(apptId);
    res.json({ message: 'Randevu durumu güncellendi.', appointment: updated });
  } catch (err) {
    sendError(res, 500, 'Durum güncellenemedi: ' + err.message);
  }
});

// İstatistik Özeti (Klinik Paneli Üst Kartları için)
app.get('/api/stats', (req, res) => {
  try {
    const doctorCount = db.prepare('SELECT COUNT(*) as c FROM doctors WHERE is_active = 1').get().c;
    const patientCount = db.prepare('SELECT COUNT(*) as c FROM patients').get().c;
    const activeApptCount = db
      .prepare("SELECT COUNT(*) as c FROM appointments WHERE status = 'AKTIF'")
      .get().c;
    const cancelledApptCount = db
      .prepare("SELECT COUNT(*) as c FROM appointments WHERE status = 'IPTAL'")
      .get().c;

    res.json({
      doctors: doctorCount,
      patients: patientCount,
      activeAppointments: activeApptCount,
      cancelledAppointments: cancelledApptCount
    });
  } catch (err) {
    sendError(res, 500, 'İstatistikler alınamadı.');
  }
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`========================================================`);
    console.log(`🦷 Diş Kliniği Randevu Sistemi Sunucusu Çalışıyor!`);
    console.log(`🌐 Web Uygulaması (Hasta & Admin): http://localhost:${PORT}`);
    console.log(`📄 Swagger API Dokümantasyonu   : http://localhost:${PORT}/api-docs`);
    console.log(`🔑 Tekil Klinik Admin Girişi    : ${CLINIC_ADMIN_EMAIL} / ${CLINIC_ADMIN_PASS}`);
    console.log(`========================================================`);
  });
}

module.exports = app;
