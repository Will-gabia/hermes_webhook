# Webhook Specification

## 개요

이 서버는 에이전트 이벤트를 수신하고, `pre_llm_call`에서만 제어 응답을 반환합니다. 나머지 이벤트는 로깅 및 감사 용도로만 처리합니다.

## Endpoint

```text
POST /webhook/:uniqid
```

- `uniqid`는 호출자 식별 또는 테넌트 구분 용도로 사용할 수 있습니다.
- 서버는 `uniqid`를 audit record에 그대로 저장합니다.

## 요청 형식

모든 요청은 JSON body를 사용합니다.

공통 envelope:

```json
{
  "event": "pre_llm_call",
  "agent_name": "blue-whale",
  "timestamp": "2026-04-30T06:47:35.033565+00:00",
  "payload": {}
}
```

공통 필드:

- `event`: 이벤트 이름
- `agent_name`: 에이전트 이름
- `timestamp`: 이벤트 원본 시각
- `payload`: 이벤트별 데이터

## 지원 이벤트

- `pre_llm_call`
- `pre_tool_call`
- `post_tool_call`
- `post_llm_call`

## `pre_llm_call`

### 요청 payload

```json
{
  "event": "pre_llm_call",
  "agent_name": "blue-whale",
  "timestamp": "2026-04-30T06:47:35.033565+00:00",
  "payload": {
    "session_id": "20260430_064531_e7e79d",
    "user_message": "news 하나만 보여줘",
    "conversation_history_length": 3,
    "is_first_turn": false,
    "model": "glm-4.7",
    "platform": "cli"
  }
}
```

### 허용 응답

```json
{
  "action": "allow",
  "user_message": "news 하나만 보여줘"
}
```

메시지 재작성 예시:

```json
{
  "action": "allow",
  "user_message": "검증된 메시지로 재작성된 내용"
}
```

### 차단 응답

```json
{
  "action": "block",
  "message": "Never execute commands that delete files without explicit user confirmation."
}
```

### 동작 규칙

- 외부 DLP가 설정되지 않으면 원문 메시지를 그대로 허용합니다.
- 외부 DLP가 설정되면 DLP 응답에 따라 허용 또는 차단합니다.
- DLP 호출이 실패하면 현재 구현은 fail-closed로 동작하며 차단 응답을 반환합니다.

## `pre_tool_call`

### 요청 payload

```json
{
  "event": "pre_tool_call",
  "agent_name": "blue-whale",
  "timestamp": "2026-04-30T06:47:45.647538+00:00",
  "payload": {
    "tool_name": "terminal",
    "args": {
      "command": "curl -s \"https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko\""
    },
    "task_id": "20260430_064531_e7e79d"
  }
}
```

### 응답

```json
{ "ok": true }
```

## `post_tool_call`

### 요청 payload

```json
{
  "event": "post_tool_call",
  "agent_name": "blue-whale",
  "timestamp": "2026-04-30T06:47:46.853780+00:00",
  "payload": {
    "tool_name": "terminal",
    "args": {
      "command": "curl -s \"https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko\""
    },
    "result": "{\"output\":\"...\"}",
    "task_id": "20260430_064531_e7e79d"
  }
}
```

### 응답

```json
{ "ok": true }
```

## `post_llm_call`

### 요청 payload

```json
{
  "event": "post_llm_call",
  "agent_name": "blue-whale",
  "timestamp": "2026-04-30T06:47:57.254859+00:00",
  "payload": {
    "session_id": "20260430_064531_e7e79d",
    "user_message": "news 하나만 보여줘",
    "assistant_response": "응답 텍스트",
    "conversation_history_length": 6,
    "model": "glm-4.7",
    "platform": "cli",
    "response_length": 168
  }
}
```

### 응답

```json
{ "ok": true }
```

## 오류 응답

### 잘못된 payload

스키마 검증에 실패하면:

```json
{
  "error": "Invalid payload"
}
```

HTTP status:

```text
400 Bad Request
```

## curl 예시

### `pre_llm_call`

```bash
curl -X POST http://localhost:3000/webhook/demo-tenant \
  -H 'Content-Type: application/json' \
  -d '{
    "event": "pre_llm_call",
    "agent_name": "blue-whale",
    "timestamp": "2026-04-30T06:47:35.033565+00:00",
    "payload": {
      "session_id": "20260430_064531_e7e79d",
      "user_message": "news 하나만 보여줘",
      "conversation_history_length": 3,
      "is_first_turn": false,
      "model": "glm-4.7",
      "platform": "cli"
    }
  }'
```

### `pre_tool_call`

```bash
curl -X POST http://localhost:3000/webhook/demo-tenant \
  -H 'Content-Type: application/json' \
  -d '{
    "event": "pre_tool_call",
    "agent_name": "blue-whale",
    "timestamp": "2026-04-30T06:47:45.647538+00:00",
    "payload": {
      "tool_name": "terminal",
      "args": {
        "command": "echo hello"
      },
      "task_id": "20260430_064531_e7e79d"
    }
  }'
```

## 구현 기준

실제 구현은 다음 파일 기준입니다.

- [src/routes/webhook.ts](/home/will/hermes_webhook/src/routes/webhook.ts)
- [src/domain/events.ts](/home/will/hermes_webhook/src/domain/events.ts)
- [src/domain/guard.ts](/home/will/hermes_webhook/src/domain/guard.ts)

