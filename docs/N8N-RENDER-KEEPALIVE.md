# n8n keep-alive for the Render voice relay

The importable workflow is `n8n/render-voice-relay-keepalive.json`.

It sends:

```text
GET https://bro-voice-relay.onrender.com/health
```

every 10 minutes, with a 45-second timeout. It also includes a manual trigger
so the endpoint can be tested immediately after import.

## Import and activate

1. In n8n, choose **Workflows → Import from File**.
2. Select `n8n/render-voice-relay-keepalive.json`.
3. Run **Manual test** once and confirm the response contains `ok: true`.
4. Publish/activate the workflow. A saved workflow that is not active will not
   run on the schedule.

n8n itself must be running continuously. Use n8n Cloud or an always-on
self-hosted instance; putting both n8n and the relay on a sleeping free
service does not keep either one awake.

This reduces Render's idle-sleep wake-up delay, but it is not an uptime
guarantee. Render can still restart the service, enforce free-plan limits, or
change its sleep policy. A paid Render instance is the reliable option for
real-time calls.
