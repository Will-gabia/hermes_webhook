# Operations Guide

## 개요

이 문서는 설치, 설정, 로그 관리, DLP 연동, 원격 감사 전송, 운영 시 주의사항을 정리합니다.

## 설치 절차

### 1. 의존성 설치

```bash
npm install
```

### 2. `.env` 파일 생성

```bash
cp .env.example .env
```

### 3. 환경변수 설정

최소 설정:

```bash
WEBHOOK_LOG_BASE_PATH=./logs
```

권장 설정 예시:

```bash
PORT=3000
WEBHOOK_LOG_BASE_PATH=./logs
DLP_ENDPOINT=https://dlp.example.com/check
DLP_API_KEY=secret
DLP_TIMEOUT_MS=5000
DLP_EXTRA_PARAMS_JSON={"tenant":"demo"}
REMOTE_AUDIT_ENDPOINT=https://audit.example.com/events
REMOTE_AUDIT_API_KEY=secret
REMOTE_AUDIT_TIMEOUT_MS=5000
REMOTE_AUDIT_EXTRA_PARAMS_JSON={"source":"hermes"}
```

### 4. 개발 서버 실행

```bash
npm run dev
```

### 5. 빌드 및 프로덕션 실행

```bash
npm run build
npm start
```

## 환경변수 설명

서버는 시작 시 기본적으로 현재 작업 디렉터리의 `.env` 파일을 읽습니다.

| 이름 | 필수 | 기본값 | 설명 |
|---|---|---:|---|
| `WEBHOOK_LOG_BASE_PATH` | 예 | 없음 | 파일 로그 저장 루트 경로 |
| `PORT` | 아니오 | `3000` | 서버 포트 |
| `DLP_ENDPOINT` | 아니오 | 없음 | 외부 DLP 검사 API endpoint |
| `DLP_API_KEY` | 아니오 | 없음 | DLP API 인증 키 |
| `DLP_TIMEOUT_MS` | 아니오 | `5000` | DLP 요청 timeout |
| `DLP_EXTRA_PARAMS_JSON` | 아니오 | `{}` | DLP 호출 시 추가 JSON 파라미터 |
| `REMOTE_AUDIT_ENDPOINT` | 아니오 | 없음 | 외부 감사 수집 endpoint |
| `REMOTE_AUDIT_API_KEY` | 아니오 | 없음 | 외부 감사 API 인증 키 |
| `REMOTE_AUDIT_TIMEOUT_MS` | 아니오 | `5000` | 외부 감사 요청 timeout |
| `REMOTE_AUDIT_EXTRA_PARAMS_JSON` | 아니오 | `{}` | 외부 감사 호출 시 추가 JSON 파라미터 |

## 로그 저장 규칙

### 포맷

- JSONL
- UTF-8
- 한 줄당 하나의 이벤트

### 경로 구조

```text
{WEBHOOK_LOG_BASE_PATH}/YYYY/MM/DD/{event}.jsonl
```

예시:

```text
logs/2026/04/30/pre_llm_call.jsonl
logs/2026/04/30/pre_tool_call.jsonl
logs/2026/04/30/post_tool_call.jsonl
logs/2026/04/30/post_llm_call.jsonl
```

### 기록되는 주요 필드

- `uniqid`
- `received_at`
- `event`
- `agent_name`
- `event_timestamp`
- `payload`

## DLP 동작

### DLP 미설정

- `DLP_ENDPOINT`가 없으면 bypass provider가 사용됩니다.
- `pre_llm_call`은 원문 메시지를 그대로 허용합니다.

### DLP 설정

- `HttpDlpProvider`가 사용됩니다.
- 요청은 JSON body로 전송됩니다.
- body에는 `payload`와 `DLP_EXTRA_PARAMS_JSON` 내용이 함께 포함됩니다.

예상 응답 형식:

허용:

```json
{
  "action": "allow",
  "user_message": "검증 또는 재작성된 메시지"
}
```

차단:

```json
{
  "action": "block",
  "message": "차단 메시지"
}
```

### DLP 실패 시 동작

현재 구현은 fail-closed입니다.

응답:

```json
{
  "action": "block",
  "message": "Request blocked because message validation is temporarily unavailable."
}
```

## 원격 감사 전송 동작

### 비활성화

- `REMOTE_AUDIT_ENDPOINT`가 없으면 외부 감사 sink는 등록되지 않습니다.

### 활성화

- 모든 이벤트는 파일 sink에 기록된 뒤, 추가로 원격 감사 sink로 전송됩니다.
- 전송 body에는 `record`와 `REMOTE_AUDIT_EXTRA_PARAMS_JSON` 내용이 포함됩니다.

### 실패 시 동작

- 원격 감사 실패는 webhook 응답을 실패로 바꾸지 않습니다.
- 파일 로그가 성공하면 요청은 계속 성공 처리됩니다.

## HTTP 처리 규칙

- `pre_llm_call`만 제어 응답을 반환합니다.
- `pre_tool_call`, `post_tool_call`, `post_llm_call`은 로깅 전용입니다.
- payload가 스키마와 맞지 않으면 `400`을 반환합니다.
- 파일 로그 기록 자체가 실패하면 요청도 실패할 수 있습니다.

## 운영 권장 사항

- `WEBHOOK_LOG_BASE_PATH`는 충분한 디스크 공간이 있는 경로를 사용합니다.
- 로그 디렉터리는 외부 logrotate 또는 배치 작업으로 압축/정리하는 편이 좋습니다.
- 원격 감사 endpoint가 느리거나 불안정하면 timeout 값을 짧게 유지하는 편이 안전합니다.
- 외부 DLP를 붙일 경우, DLP 응답 형식은 서버 구현과 정확히 맞춰야 합니다.

## 검증 명령

테스트:

```bash
npm test -- --run
```

빌드:

```bash
npm run build
```

## 관련 파일

- [src/config/env.ts](/home/will/hermes_webhook/src/config/env.ts)
- [src/server.ts](/home/will/hermes_webhook/src/server.ts)
- [src/integrations/audit/file-audit-sink.ts](/home/will/hermes_webhook/src/integrations/audit/file-audit-sink.ts)
- [src/integrations/audit/remote-audit-sink.ts](/home/will/hermes_webhook/src/integrations/audit/remote-audit-sink.ts)
- [src/integrations/dlp/http-dlp-provider.ts](/home/will/hermes_webhook/src/integrations/dlp/http-dlp-provider.ts)
