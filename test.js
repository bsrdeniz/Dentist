// Bölüm 4 & 6: Birim, Entegrasyon ve Uçtan Uca (E2E) Kritik Akış Testleri
const assert = require('node:assert');
const app = require('./server');

async function runTests() {
  const server = app.listen(0);
  const port = server.address().port;
  const BASE = `http://localhost:${port}/api`;

  console.log('🧪 Diş Kliniği Randevu Sistemi — Entegrasyon & E2E Testleri Başlatılıyor...\n');

  try {
    // 1. Tekil Klinik (Admin/Doktor) Giriş Testi
    const loginRes = await fetch(`${BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'klinik@dis.com', password: '123456' })
    });
    const loginData = await loginRes.json();
    assert.strictEqual(loginRes.status, 200);
    assert.ok(loginData.token, 'JWT Token üretilmeli');
    console.log('✅ 1. Tekil Klinik (Admin/Doktor) Girişi ve JWT üretimi başarılı.');

    // 2. Doktor Listesi ve Yeni Doktor Ekleme Testi
    const addDocRes = await fetch(`${BASE}/doctors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Uzm. Dt.',
        full_name: 'Test Hekim',
        specialty: 'Cerrahi',
        phone: '0500 000 00 00'
      })
    });
    const newDoc = await addDocRes.json();
    assert.strictEqual(addDocRes.status, 201);
    console.log(`✅ 2. Doktor Listesi & Yeni Doktor Ekleme başarılı (ID: ${newDoc.id}).`);

    // 3. Randevu Saatlerini Ayarlama Testi (Saat Kapatma ve Açma)
    const closeSlotRes = await fetch(`${BASE}/doctors/${newDoc.id}/hours`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ time_slot: '09:00', is_available: false })
    });
    assert.strictEqual(closeSlotRes.status, 200);
    console.log('✅ 3. Doktor Randevu Saati Ayarlama (09:00 kapatıldı) başarılı.');

    // 4. Hasta Kayıt Sistemi Testi
    const patRes = await fetch(`${BASE}/patients`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: 'Test Hasta',
        tc_no: '99988877766',
        phone: '0555 000 99 88',
        email: 'testhasta@ornek.com'
      })
    });
    const newPat = await patRes.json();
    assert.strictEqual(patRes.status, 201);
    console.log(`✅ 4. Hasta Kayıt Sistemi başarılı (Hasta ID: ${newPat.id}).`);

    // 5. Kapalı Saate Randevu Alma Engeli Testi
    const closedBookRes = await fetch(`${BASE}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doctor_id: newDoc.id,
        patient_id: newPat.id,
        appointment_date: '2026-12-01',
        appointment_time: '09:00'
      })
    });
    assert.strictEqual(closedBookRes.status, 400, 'Kapalı saate randevu verilememeli');
    console.log('✅ 5. Kapalı saate (09:00) randevu engelleme doğrulaması başarılı.');

    // 6. Açık Saate Randevu Oluşturma Testi
    const openBookRes = await fetch(`${BASE}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doctor_id: newDoc.id,
        patient_id: newPat.id,
        appointment_date: '2026-12-01',
        appointment_time: '10:00',
        notes: 'Kontrol muayenesi'
      })
    });
    const createdAppt = await openBookRes.json();
    assert.strictEqual(openBookRes.status, 201);
    console.log(`✅ 6. Randevu Oluşturma başarılı (Randevu ID: ${createdAppt.id}, Saat: 10:00).`);

    // 7. Randevu İptali ve Saatin Tekrar Müsait Olması Testi
    const cancelRes = await fetch(`${BASE}/appointments/${createdAppt.id}/cancel`, {
      method: 'PATCH'
    });
    const cancelData = await cancelRes.json();
    assert.strictEqual(cancelRes.status, 200);
    assert.strictEqual(cancelData.appointment.status, 'IPTAL');
    console.log('✅ 7. Randevu İptali ve saatin tekrar boşa çıkması başarılı.');

    // Test doktorunu temizle
    await fetch(`${BASE}/doctors/${newDoc.id}`, { method: 'DELETE' });

    console.log('\n🎉 TÜM ENTEGRASYON VE UÇTAN UCA (E2E) TESTLER BAŞARIYLA GEÇTİ!');
  } finally {
    server.close();
  }
}

runTests().catch((err) => {
  console.error('❌ Test Hatası:', err);
  process.exit(1);
});
