import json
import os
import time

import boto3
from boto3.dynamodb.conditions import Key
from openai import OpenAI

client = OpenAI(api_key=os.environ["OPENAI_API_KEY"])
MODEL = os.environ.get("OPENAI_MODEL", "gpt-4.1-mini")

dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table("chat-history")

CORS_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
}


def response(status, body):
    return {
        "statusCode": status,
        "headers": {**CORS_HEADERS, "Content-Type": "application/json"},
        "body": json.dumps(body),
    }


def get_history(user_id):
    """Return the last 6 messages for this user, oldest first."""
    result = table.query(
        KeyConditionExpression=Key("user_id").eq(user_id),
        ScanIndexForward=False,  # newest first
        Limit=6,
    )
    items = list(reversed(result.get("Items", [])))
    return [{"role": i["role"], "content": i["content"]} for i in items]


def save_message(user_id, ts, role, content):
    table.put_item(
        Item={"user_id": user_id, "timestamp": ts, "role": role, "content": content}
    )


def lambda_handler(event, context):
    # Function URL events carry the method here. The Lambda console Test event
    # has no method, so default to POST to let Task 3's test event work.
    method = (
        event.get("requestContext", {}).get("http", {}).get("method")
        or event.get("httpMethod")
        or "POST"
    )

    if method == "OPTIONS":
        return {"statusCode": 200, "headers": CORS_HEADERS, "body": ""}

    if method != "POST":
        return response(405, {"error": f"Method {method} not allowed. Use POST."})

    try:
        body = json.loads(event.get("body") or "{}")
    except json.JSONDecodeError:
        return response(400, {"error": "Body must be valid JSON."})

    user_prompt = body.get("user_prompt")
    if not user_prompt:
        return response(400, {"error": "Missing 'user_prompt' in request body."})

    user_id = body.get("user_id", "test-user")

    try:
        history = get_history(user_id)
        messages = history + [{"role": "user", "content": user_prompt}]

        start = time.perf_counter()
        ai = client.responses.create(model=MODEL, input=messages)
        openai_ms = round((time.perf_counter() - start) * 1000)

        ai_reply = ai.output_text

        now_ms = int(time.time() * 1000)
        save_message(user_id, now_ms, "user", user_prompt)
        save_message(user_id, now_ms + 1, "assistant", ai_reply)

        return response(
            200, {"ai_reply": ai_reply, "openai_response_time_ms": openai_ms}
        )
    except Exception as e:
        print("Error:", repr(e))
        return response(500, {"error": str(e)})
