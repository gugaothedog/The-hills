import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const storageRulesPath = path.resolve(process.cwd(), 'storage.rules');

test('firestore.rules includes global default-deny and all collections from blueprint', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

  assert.ok(rules.includes("rules_version = '2';"));
  assert.ok(rules.includes('match /{document=**} {\n      allow read, write: if false;\n    }'));

  const expectedCollections = [
    'users',
    'plans',
    'clinics',
    'slot_locks',
    'clinic_members',
    'professionals',
    'appointments',
    'subscriptions',
    'reviews',
    'verifications',
    'notifications',
    'admin_logs',
  ];

  for (const col of expectedCollections) {
    assert.ok(rules.includes(`match /${col}/`), `Missing security rule block for ${col}`);
  }

  const blueprintPaths = Object.keys(blueprint.firestore);
  assert.ok(blueprintPaths.length >= 12);
});

test('firestore.rules enforces Dirty Dozen invariants and 12 Dentist Verification states', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const storageRules = fs.readFileSync(storageRulesPath, 'utf8');

  // 1. Self-admin escalation blocked
  assert.ok(rules.includes("incoming().role != 'admin'"));
  // 2. Private verifications restricted to owner or admin
  assert.ok(rules.includes('match /verifications/{verificationId}'));
  assert.ok(rules.includes('isOwner(existing().ownerId) || isAdmin()'));
  // 3. Clinics and verifications enforce all 12 states & block self-approval
  for (const status of [
    'nao_verificado',
    'aguardando_documentos',
    'documentos_recebidos',
    'em_analise_automatica',
    'aguardando_consulta_oficial',
    'em_revisao_humana',
    'aprovado',
    'reprovado',
    'dados_divergentes',
    'inscricao_nao_localizada',
    'consulta_indisponivel',
    'documentacao_pendente',
  ]) {
    assert.ok(rules.includes(`'${status}'`), `Missing verification status ${status} in firestore.rules`);
  }
  assert.ok(rules.includes("incoming().verificationStatus in ['nao_verificado', 'aguardando_documentos']"));
  assert.ok(rules.includes('incoming().clinicVerifiedBadge == existing().clinicVerifiedBadge'));
  // Owner update on /verifications cannot forge officialCheck, approvedBy, approvedAt, or status='aprovado'
  assert.ok(rules.includes("'dentistProfile', 'documents', 'status', 'geminiReport', 'divergencesFound', 'history', 'updatedAt'"));
  // 4. Atomic double-booking prevention via slot_locks & existsAfter
  assert.ok(rules.includes('!exists(/databases/$(database)/documents/clinics/$(clinicId)/slot_locks/$(slotKey))'));
  assert.ok(rules.includes('existsAfter(/databases/$(database)/documents/appointments/$(incoming().appointmentId))'));
  assert.ok(rules.includes('existsAfter(/databases/$(database)/documents/clinics/$(incoming().clinicId)/slot_locks/$(incoming().slotKey))'));
  // 5. Verified review requires completed appointment
  assert.ok(rules.includes("status == 'completed'"));
  // 6. Admin logs are append-only
  assert.ok(rules.includes('allow update, delete: if false;'));
  // 7. Email verification guard for admin email
  assert.ok(rules.includes('request.auth.token.email_verified == true'));
  // 8. Storage private docs restricted to owner or authorized admin
  assert.ok(storageRules.includes('match /clinics/{clinicId}/private_docs/{ownerUid}/{fileName}'));
  assert.ok(storageRules.includes('request.auth.uid == ownerUid'));
  // 9. Subscriptions allow paymentProvider and users allow non-admin portal role sync
  assert.ok(rules.includes("'paymentProvider'"));
  assert.ok(rules.includes("incoming().role in ['patient', 'clinic_owner', 'clinic_member']"));
});

