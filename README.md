# Hermes Webhook

Hono + TypeScript 기반 webhook 서버입니다. 에이전트 이벤트를 `POST /webhook/:uniqid`로 수신하고, 모든 이벤트를 로그로 남기며, `pre_llm_call`에 대해서만 메시지 검증과 차단 응답을 수행합니다.

## 주요 기능

- `pre_llm_call`, `pre_tool_call`, `post_tool_call`, `post_llm_call` 지원
- `pre_llm_call`에 대한 `allow` / `block` 제어 응답
- JSONL 파일 로그 저장
- `YYYY/MM/DD/{event}.jsonl` 구조의 날짜 기반 로그 관리
- 외부 DLP 연동 가능
- 외부 감사 시스템으로의 best-effort 전송 가능
- 향후 DB sink 추가를 고려한 로깅 추상화

## 디렉터리 개요

```text
src/
  app.ts
  server.ts
  config/env.ts
  domain/
  integrations/
  routes/
  utils/
tests/
docs/
```

## 요구 사항

- Node.js 20 이상 권장
- npm 10 이상 권장

## 설치

```bash
npm install
cp .env.example .env
```

## 빠른 시작

1. 로그 디렉터리를 정합니다.
2. 환경변수를 설정합니다.
3. 개발 서버 또는 빌드된 서버를 실행합니다.

예시:

```bash
# edit .env first
npm run dev
```

서버는 기본적으로 `http://localhost:3000`에서 동작합니다.

## 최소 설정

기본 설정은 `.env.example`을 복사해서 `.env`로 관리하는 방식을 권장합니다.

```bash
cp .env.example .env
```

필수 값:

```bash
WEBHOOK_LOG_BASE_PATH=./logs
```

선택 환경변수:

```bash
PORT=3000
DLP_ENDPOINT=https://dlp.example.com/check
DLP_API_KEY=secret
DLP_TIMEOUT_MS=5000
DLP_EXTRA_PARAMS_JSON={"tenant":"demo"}
REMOTE_AUDIT_ENDPOINT=https://audit.example.com/events
REMOTE_AUDIT_API_KEY=secret
REMOTE_AUDIT_TIMEOUT_MS=5000
REMOTE_AUDIT_EXTRA_PARAMS_JSON={"source":"hermes"}
```

`DLP_ENDPOINT`가 없으면 메시지 검증은 bypass 됩니다.  
`REMOTE_AUDIT_ENDPOINT`가 없으면 원격 감사 전송은 비활성화됩니다.

## 실행

개발 모드:

```bash
npm run dev
```

빌드:

```bash
npm run build
```

프로덕션 실행:

```bash
npm start
```

## 테스트

전체 테스트:

```bash
npm test -- --run
```

## 응답 동작 요약

- `pre_llm_call`
  - 허용: `{ "action": "allow", "user_message": "..." }`
  - 차단: `{ "action": "block", "message": "..." }`
- `pre_tool_call`, `post_tool_call`, `post_llm_call`
  - 성공: `{ "ok": true }`
- 잘못된 payload
  - `400 Bad Request`

## 로그 저장 방식

로그는 JSONL 형식으로 저장됩니다.

예시:

```text
logs/2026/04/30/pre_llm_call.jsonl
logs/2026/04/30/pre_tool_call.jsonl
logs/2026/04/30/post_tool_call.jsonl
logs/2026/04/30/post_llm_call.jsonl
```

각 줄은 하나의 이벤트 레코드입니다.

## 문서

- 상세 webhook 계약: [docs/webhook-spec.md](/home/will/hermes_webhook/docs/webhook-spec.md)
- 운영 및 설정 가이드: [docs/operations.md](/home/will/hermes_webhook/docs/operations.md)
- 설계 문서: [docs/superpowers/specs/2026-04-30-hermes-webhook-design.md](/home/will/hermes_webhook/docs/superpowers/specs/2026-04-30-hermes-webhook-design.md)
