// Bölüm 4: API Dokümantasyonu (OpenAPI / Swagger)
const swaggerDocument = {
  openapi: '3.0.0',
  info: {
    title: 'Diş Kliniği Randevu Sistemi API',
    version: '1.0.0',
    description:
      'Web ve Mobil İstemciler için Ortak Diş Kliniği Randevu Sistemi REST API. Tekil Klinik (Admin/Doktor) Paneli ve Hasta Randevu Paneli uç noktalarını içerir.'
  },
  servers: [
    {
      url: 'http://localhost:4000',
      description: 'Yerel Geliştirme Sunucusu'
    }
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT'
      }
    }
  },
  paths: {
    '/api/auth/login': {
      post: {
        tags: ['1. Klinik Tekil Giriş (Auth)'],
        summary: 'Tekil Klinik / Doktor Admin Girişi (JWT Üretir)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  email: { type: 'string', example: 'klinik@dis.com' },
                  password: { type: 'string', example: '123456' }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'Başarılı giriş ve JWT token' },
          401: { description: 'Hatalı klinik bilgileri ({ error, code })' }
        }
      }
    },
    '/api/doctors': {
      get: {
        tags: ['2. Doktor Listesi & Saat Ayarları'],
        summary: 'Tüm doktorları ve çalışma saatlerini listeler',
        responses: { 200: { description: 'Doktor listesi' } }
      },
      post: {
        tags: ['2. Doktor Listesi & Saat Ayarları'],
        summary: 'Kliniğe yeni doktor ekler ve varsayılan randevu saatlerini oluşturur',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string', example: 'Uzm. Dt.' },
                  full_name: { type: 'string', example: 'Caner Aydın' },
                  specialty: { type: 'string', example: 'Pedodonti (Çocuk Diş)' },
                  phone: { type: 'string', example: '0532 000 11 22' }
                }
              }
            }
          }
        },
        responses: { 201: { description: 'Doktor eklendi' } }
      }
    },
    '/api/doctors/{id}/hours': {
      get: {
        tags: ['2. Doktor Listesi & Saat Ayarları'],
        summary: 'Belirli bir doktorun çalışma saatlerini ve seçilen tarihteki doluluk durumunu getirir',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'date', in: 'query', required: false, schema: { type: 'string', example: '2026-11-04' } }
        ],
        responses: { 200: { description: 'Saat dilimleri ve müsaitlik durumu' } }
      },
      put: {
        tags: ['2. Doktor Listesi & Saat Ayarları'],
        summary: 'Doktorun randevu saatini açar / kapatır veya yeni saat dilimi ekler',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } }
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  time_slot: { type: 'string', example: '10:00' },
                  is_available: { type: 'boolean', example: true }
                }
              }
            }
          }
        },
        responses: { 200: { description: 'Randevu saati güncellendi' } }
      }
    },
    '/api/patients': {
      get: {
        tags: ['3. Hasta Kayıt Sistemi'],
        summary: 'Kayıtlı hastaları listeler veya arar',
        responses: { 200: { description: 'Hasta listesi' } }
      },
      post: {
        tags: ['3. Hasta Kayıt Sistemi'],
        summary: 'Yeni hasta kaydı oluşturur',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  full_name: { type: 'string', example: 'Selin Demir' },
                  tc_no: { type: 'string', example: '34567890123' },
                  phone: { type: 'string', example: '0530 111 22 33' },
                  email: { type: 'string', example: 'selin@ornek.com' }
                }
              }
            }
          }
        },
        responses: { 201: { description: 'Hasta kaydedildi' } }
      }
    },
    '/api/appointments': {
      get: {
        tags: ['4. Randevu Oluşturma, Takip & İptal'],
        summary: 'Randevuları listeler (Tarih, doktor veya telefon ile filtrelenebilir)',
        parameters: [
          { name: 'phone', in: 'query', required: false, schema: { type: 'string' } },
          { name: 'doctor_id', in: 'query', required: false, schema: { type: 'integer' } },
          { name: 'date', in: 'query', required: false, schema: { type: 'string' } }
        ],
        responses: { 200: { description: 'Randevu listesi' } }
      },
      post: {
        tags: ['4. Randevu Oluşturma, Takip & İptal'],
        summary: 'Yeni randevu oluşturur (Çakışma ve doktor saat kontrolü yapar)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  doctor_id: { type: 'integer', example: 1 },
                  patient_id: { type: 'integer', example: 1 },
                  patient_name: { type: 'string', example: 'Ali Veli' },
                  patient_phone: { type: 'string', example: '0532 999 88 77' },
                  patient_tc: { type: 'string', example: '11122233344' },
                  appointment_date: { type: 'string', example: '2026-11-05' },
                  appointment_time: { type: 'string', example: '14:30' },
                  notes: { type: 'string', example: 'Diş ağrısı şikayeti' }
                }
              }
            }
          }
        },
        responses: {
          201: { description: 'Randevu başarıyla oluşturuldu' },
          400: { description: 'Seçilen saat dolu veya kapalı ({ error, code })' }
        }
      }
    },
    '/api/appointments/{id}/cancel': {
      patch: {
        tags: ['4. Randevu Oluşturma, Takip & İptal'],
        summary: 'Randevuyu iptal eder (Hasta veya Klinik tarafından)',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } }
        ],
        responses: { 200: { description: 'Randevu iptal edildi ve saat tekrar boşa çıktı' } }
      }
    },
    '/api/appointments/{id}/status': {
      patch: {
        tags: ['4. Randevu Oluşturma, Takip & İptal'],
        summary: 'Klinik/Doktor panelinden randevu durumunu günceller (AKTIF, TAMAMLANDI, IPTAL)',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } }
        ],
        responses: { 200: { description: 'Randevu durumu güncellendi' } }
      }
    }
  }
};

module.exports = swaggerDocument;
