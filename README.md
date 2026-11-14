# Serverless Chatbot with AWS Lambda and OpenAI API

A serverless chatbot built with AWS Lambda (Python 3.12), the OpenAI Responses API,
DynamoDB for conversation history, and a static web interface hosted on AWS Amplify.

## Live links

| | URL |
|---|---|
| **Lambda Function URL** | `https://xmj46ny6tiuqesp7ypb2ljiv6e0tdzmu.lambda-url.us-east-1.on.aws/` |
| **Amplify website** | https://main.d2lo5ut71471j1.amplifyapp.com/ |

## Architecture

```
Browser (Amplify-hosted HTML/JS)
        │  POST { user_prompt, user_id }
        ▼
Lambda Function URL  ──►  Lambda: open-ai-chatbot (Python 3.12, LabRole)
                              │  query last 6 messages / put new messages
                              ├──► DynamoDB: chat-history
                              │  client.responses.create(...)
                              └──► OpenAI Responses API
```

## Repository structure

```
lambda/
  lambda_function.py   Lambda handler
  layers.txt           How the openai layer was built and attached
  openai-layer.zip     Layer ZIP uploaded to AWS
frontend/
  index.html           Chat UI
  style.css            Styling
  app.js               API calls, chat history, timing chart (Chart.js)
screenshots/
  lambda-test.png         Lambda console test response
  chat-with-history.png   Chatbot on Amplify, with history and timing chart
  response-time.png       Response time chart and averages (close-up)
```

## Lambda function

- **Name:** `open-ai-chatbot`
- **Runtime:** Python 3.12 (x86_64)
- **Execution role:** `LabRole`
- **Layer:** `openai-layer` (see `lambda/layers.txt`)
- **Timeout:** 30 seconds (the default 3 seconds is too short for OpenAI calls)
- **Environment variables:** `OPENAI_API_KEY` (not committed to the repo); optional `OPENAI_MODEL` (default `gpt-4.1-mini`)

### API

`POST` to the Function URL with a JSON body:

```json
{ "user_prompt": "Who are you?", "user_id": "a-uuid-generated-by-the-browser" }
```

Response:

```json
{ "ai_reply": "I am an AI assistant...", "openai_response_time_ms": 842 }
```

| Method | Behavior |
|---|---|
| `POST` | Calls OpenAI and returns `200` with `ai_reply` and `openai_response_time_ms` |
| `OPTIONS` | CORS preflight: returns `200` with the CORS headers |
| Any other method | Returns `405 Method Not Allowed` |
| Missing `user_prompt` or invalid JSON | Returns `400` |

Every response includes these CORS headers:
`Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: POST, OPTIONS`,
`Access-Control-Allow-Headers: Content-Type`.
The Function URL's own CORS setting is left disabled, so the function controls the headers.

If `user_id` is omitted (for example, in the Lambda console test event), the
default value `test-user` is used.

## DynamoDB configuration

- **Table name:** `chat-history`
- **Partition key:** `user_id` (String). Each browser generates a UUID with `crypto.randomUUID()` and keeps it in `localStorage`, so every user has a separate conversation.
- **Sort key:** `timestamp` (Number). Epoch time in milliseconds. The assistant reply is stored at `timestamp + 1`, so it always sorts after the user message.
- **Additional attributes:**
  - `role` (String): `user` or `assistant`
  - `content` (String): the message text
- **Capacity:** on-demand (default settings)

### How history is used

1. Query `user_id = :id` with `ScanIndexForward=False, Limit=6` to get the **last 6 messages**.
2. Reverse them to chronological order and append the new user message.
3. Send the list as `input` to `client.responses.create`.
4. Store both the user message and the AI reply in the table.

Because only the last 6 messages (3 exchanges) are sent to the model, the bot
deliberately forgets details mentioned more than 3 exchanges ago. In
`screenshots/chat-with-history.png`, the bot answers "what's my name?" correctly
using earlier history. The final "again what's my name?" is not answered, because
the name had fallen outside the 6-message window by then. That is the expected
behavior.

## Response time measurement (Task 9)

- **OpenAI API time:** measured in Lambda with `time.perf_counter()` around `client.responses.create` and returned as `openai_response_time_ms`.
- **Total request time:** measured in the browser with `performance.now()` around the `fetch` call. It includes network time, Lambda execution and the OpenAI call.
- A Chart.js line chart shows both values for each request. The average of each is shown above the chart. Both update after every request. Measurements are kept only for the current browser session and are not stored in DynamoDB.

## Testing

**Lambda console test event:**

```json
{ "body": "{\"user_prompt\": \"Who are you?\"}" }
```

**Curl:**

```bash
curl -X POST "https://xmj46ny6tiuqesp7ypb2ljiv6e0tdzmu.lambda-url.us-east-1.on.aws/" \
  -H "Content-Type: application/json" \
  -d '{"user_prompt":"Who are you?","user_id":"curl-test"}'

curl -i -X GET "https://xmj46ny6tiuqesp7ypb2ljiv6e0tdzmu.lambda-url.us-east-1.on.aws/"   # -> 405
```

## Frontend deployment (AWS Amplify)

1. Set `FUNCTION_URL` in `frontend/app.js`.
2. Zip `index.html`, `style.css` and `app.js`, with the files at the root of the ZIP.
3. Amplify -> Create new app -> Deploy without Git -> drag and drop the ZIP -> Save and deploy.

## Screenshots

**Lambda test response**

![Lambda test](screenshots/lambda-test.png)

**Chatbot on Amplify with conversation history and response times**

![Chat with history](screenshots/chat-with-history.png)

![Response times](screenshots/response-time.png)
