# Application server

Run `npm start` with `GOOGLE_WEB_CLIENT_ID` set to the Web Client ID registered for this application's origin. The server defaults to `http://127.0.0.1:3000`; set `APP_PORT` to use another port. Register the exact origin with Google before using GIS in the later UI ticket.

Plain HTTP is limited to loopback. For HTTPS, set both `TLS_KEY_FILE` and `TLS_CERT_FILE` to the server's PEM files. `APP_HOST` may select the listening host. The cookie gains `Secure` whenever TLS is enabled. The server rejects missing or invalid client ID, incomplete TLS configuration, invalid port, and nonloopback plain HTTP at startup.

The application serves `/`, `/login/`, `/register/`, their existing scripts/assets, and the catalog JSON alongside the auth API. `tests/serve.mjs` remains the M3 static test harness. `npm run test:m4-wp11` exercises the active auth routes with a controlled verifier in disposable processes; the production entrypoint always constructs `google-auth-library`'s `OAuth2Client`.
