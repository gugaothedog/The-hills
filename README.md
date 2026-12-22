# OdontoConnect — Busca, Divulgação e Agendamento Odontológico

Plataforma completa de busca por proximidade, divulgação com planos de assinatura mensal fixa, agendamento transacional sem duplicidade, painel administrativo do proprietário e pré-análise documental com **Google Gemini**.

---

## 1. Como instalar as dependências

Certifique-se de possuir **Node.js 22+** e **npm** instalados. Na raiz do projeto, execute:

```bash
npm install
```

Para executar os testes unitários das regras de negócio (distância Haversine, rodízio patrocinado, bloqueio de planos, prevenção de reservas duplicadas e invariantes de segurança):

```bash
npm test
npx --yes tsx --test firestore.rules.test.ts
```

---

## 2. Como configurar o Firebase

O projeto utiliza:
- **Firebase Authentication** (Login Google via `signInWithPopup`)
- **Cloud Firestore** (`firebase-blueprint.json`, `firestore.rules`, `firestore.indexes.json`)
- **Firebase Storage** (`storage.rules`, separando imagens públicas `/clinics/{id}/public/` de documentos privados `/clinics/{id}/private_docs/`)
- **Firebase Cloud Messaging (FCM)** & **Firebase App Check** (pronto para habilitação por chave reCAPTCHA Enterprise / Play Integrity / App Attest em produção)

Passos para conectar seu próprio projeto Firebase (se desejar alterar o projeto provisionado):
1. No Console do Firebase, habilite **Authentication → Google**.
2. Crie o banco **Cloud Firestore** e o bucket **Firebase Storage**.
3. Atualize `firebase-applet-config.json` com as credenciais web do seu projeto.
4. Faça o deploy das regras de segurança e índices:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage
   ```
5. Para **Firebase App Check** em produção, registre seu app Web/Android/iOS no Console do Firebase e adicione `recaptchaSiteKey` em `firebase-applet-config.json`.
6. Para **Firebase Cloud Messaging (FCM)** em push nativo, gere o par de chaves VAPID em *Configurações do Projeto → Cloud Messaging* e configure o Service Worker `firebase-messaging-sw.js` com as chaves públicas do projeto.

---

## 3. Como configurar o Google Gemini

A integração com a IA do Google Gemini é executada **exclusivamente no backend** (`server.ts`, rotas `/api/gemini/*`), usando o SDK oficial `@google/genai` via **Interactions API** (`ai.interactions.create`), modelo padrão `gemini-3.5-flash-lite` (mais rápido) e fallback automático para `gemini-helium` e `gemini-4-hydrogen`.

- A IA extrai dados via OCR e análise multimodal (Nome, CPF, CNPJ, Responsável Técnico, CRO, UF, validade, campos ausentes e divergências) em `/api/gemini/analyze-documents` e realiza pesquisa fundamentada em portais oficiais do CFO/CRO em `/api/gemini/verify-cro`.
- **Regra de segurança obrigatória**: A IA **nunca aprova automaticamente** uma clínica ou dentista. Toda solicitação é encaminhada ao painel administrativo (`awaiting_manual`) para decisão humana.

---

## 4. Como cadastrar a chave da API com segurança

**Nunca** coloque `GEMINI_API_KEY` em arquivos frontend (`src/*`), no repositório Git ou em variáveis prefixadas com `VITE_`.

1. No **Google AI Studio**, configure as variáveis no painel **Settings → Secrets**:
   - `GEMINI_API_KEY` (obrigatória para rotas `/api/gemini/*`)
   - `GOOGLE_MAPS_API_KEY` (opcional, para avaliações reais do Google Places em `/api/places/top-rated`)
2. Em servidores locais ou ao exportar o projeto para rodar fora do AI Studio, copie `.env.example` para `.env` (ignorado pelo Git) e preencha suas próprias chaves:
   ```bash
   cp .env.example .env
   ```
   ```env
   GEMINI_API_KEY="sua_chave_gemini_aqui"
   GOOGLE_MAPS_API_KEY="sua_chave_maps_aqui"
   PORT=3000
   ```
3. No painel administrativo do proprietário (**Administração → Integrações → Google Gemini**), você pode verificar o status da chave no servidor, selecionar o modelo, ativar/desativar a integração, testar a conexão real e acompanhar erros sem jamais expor a chave na interface.

---

## 5. Como executar o aplicativo

Em modo de desenvolvimento (Express + Vite + rotas `/api/gemini/*` na porta `3000`):

```bash
npm run dev
```

Para validar compilação de produção e iniciar o servidor:

```bash
npm run build
npm start
```

---

## 6. Como criar e acessar as três contas de teste

As três contas de teste existem **exclusivamente em ambiente de desenvolvimento** (`isTest: true`) e **não aparecem para usuários reais** em produção.

### Acesso rápido no ambiente de desenvolvimento
1. Inicie o app com `npm run dev`.
2. Na barra superior **"Ambiente Dev (Contas de Teste)"**, selecione diretamente qualquer perfil:
   - **Paciente Teste**
   - **Clínica Teste Essencial (R$ 29,99/mês)**
   - **Clínica Teste Destaque (R$ 59,99/mês)**
   - **Clínica Teste Premium (R$ 99,99/mês)**
   - **Proprietário / Admin**
   - **Simular Produção (Banco Vazio)** — oculta todas as clínicas de teste para validar que a produção inicia sem dados fictícios.

### Inicialização com Firebase Auth Emulator (sem senhas fixas no código)
```bash
FIRESTORE_EMULATOR_HOST="127.0.0.1:8080" \
FIREBASE_AUTH_EMULATOR_HOST="127.0.0.1:9099" \
npx tsx scripts/seed-dev.ts
```
O script gera senhas efêmeras aleatórias em tempo de execução e as imprime no terminal (ou utiliza `DEV_SEED_PASSWORD` definida no shell).

---

## 7. Como configurar os planos

Os três planos possuem cobrança mensal fixa (sem comissão por agendamento):
- **Plano Essencial — R$ 29,99/mês**: Perfil público, busca orgânica/proximidade, agenda diária, até 1 profissional e 4 fotos.
- **Plano Destaque — R$ 59,99/mês**: Tudo do Essencial + carrossel em destaque, fotos ampliadas, agenda semanal/mensal, filtros avançados e estatísticas.
- **Plano Premium — R$ 99,99/mês**: Tudo do Destaque + rodízio patrocinado dentro do raio de busca, múltiplos profissionais, funcionários com permissões individuais, lista de espera, link/QR Code exclusivo e exportação CSV.

O proprietário pode alterar nomes, preços, recursos e limites numéricos (profissionais, funcionários, unidades, MB de armazenamento, fotos) diretamente em **Administração → Planos e Limites**, com efeito imediato nas travas de permissão.

---

## 8. Como testar a verificação documental

1. Acesse a área **Clínica → Verificação Documental (IA)** (ou cadastre uma nova clínica pelo assistente de 5 etapas).
2. Selecione o tipo de documento (CNPJ, CRO da clínica, RG/CNH do RT, CRO/UF do RT ou vínculo) e envie uma imagem ou PDF.
3. Clique em **"Analisar documentos com Google Gemini"**.
4. Se `GEMINI_API_KEY` estiver configurada no servidor, o backend enviará o documento ao Gemini e exibirá o relatório estruturado. Caso a chave não esteja conectada, o sistema informará o erro real sem simular respostas.
5. Acesse **Administração → Clínicas e Documentos** para revisar os arquivos privados, consultar o relatório da IA e **Aprovar**, **Reprovar**, **Solicitar documentos** ou **Suspender** a clínica.

---

## 9. Como configurar o ambiente de produção

- O ambiente de produção (`NODE_ENV=production` / `npm run build`) **não exibe nenhuma clínica, profissional, avaliação ou agendamento de teste** (`isTest: true` é filtrado na query do Firestore e na camada de busca).
- O primeiro usuário autenticado com o e-mail proprietário configurado nas regras de segurança (`luizgustavo14102010@gmail.com`) ou cadastrado na coleção `/admins/{uid}` assume o controle administrativo.
- Configure um provedor de pagamentos recorrentes (ex.: Stripe Subscriptions, Asaas ou Mercado Pago) utilizando webhooks autenticados no backend para atualizar `/subscriptions/{clinicId}` sem jamais salvar dados de cartão de crédito no Firestore.

---

## 10. Como publicar para Android e iOS

A interface foi construída em layout mobile-first responsivo (alvos táteis $\ge 44\text{px}$, barra inferior na zona natural do polegar e carrosséis horizontais táteis) pronta para empacotamento nativo em **Android** e **iOS**:

### Opção recomendada com Capacitor (build web direto para APK/AAB e IPA)
1. Gere o build web: `npm run build`
2. Instale o Capacitor e adicione as plataformas nativas:
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
   npx cap init OdontoConnect com.odontoconnect.app --web-dir=dist
   npx cap add android
   npx cap add ios
   npx cap sync
   ```
3. Configure permissões nativas (`ACCESS_FINE_LOCATION` no `AndroidManifest.xml`; `NSLocationWhenInUseUsageDescription` no `Info.plist`) e chaves do Firebase nativo (`google-services.json` e `GoogleService-Info.plist`).
4. Gere o bundle assinado (`.aab` no Android Studio para **Google Play Console** e `.ipa` no Xcode para **App Store Connect**).
