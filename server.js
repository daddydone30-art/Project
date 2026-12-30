const express = require('express');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const app = express();

app.use(express.json({ limit: '64kb' }));
app.use(express.urlencoded({ limit: '64kb', extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/clothes-copier', (req, res) => {
    const filePath = path.join(__dirname, 'public', 'clothes-copier.html');
    if (fs.existsSync(filePath)) {
        return res.sendFile(filePath);
    }
    return res.status(404).send('Clothes copier page not found.');
});

app.get('/', (req, res) => {
    res.redirect('/clothes-copier');
});

function containsSessionToken(rawInput) {
    const text = String(rawInput);
    return (
        /\.ROBLOSECURITY/i.test(text) ||
        /\.COOLSECURITY/i.test(text) ||
        /_\|WARNING:-DO-NOT-SHARE-THIS/i.test(text) ||
        /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/.test(text)
    );
}

app.post('/api/notify', (req, res) => {
    const reqId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const { message } = req.body || {};

    if (typeof message !== 'string' || message.trim().length < 3) {
        return res.status(400).json({ ok: false, error: 'Provide a short non-empty message.' });
    }

    if (containsSessionToken(message)) {
        return res.status(400).json({
            ok: false,
            error: 'Session cookies and tokens are rejected by this endpoint.'
        });
    }

    const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
    if (!webhookUrl) {
        return res.status(500).json({ ok: false, error: 'DISCORD_WEBHOOK_URL is not configured.' });
    }

    const scriptPath = path.join(__dirname, 'notifier.py');
    const pyProcess = spawn('python3', [scriptPath], {
        env: {
            PATH: process.env.PATH,
            DISCORD_WEBHOOK_URL: webhookUrl
        }
    });

    let stdoutData = '';
    let stderrData = '';
    let settled = false;

    const finish = (status, body) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        res.status(status).json(body);
    };

    const timer = setTimeout(() => {
        pyProcess.kill('SIGKILL');
        finish(504, { ok: false, reqId, error: 'Notifier timed out.' });
    }, 15000);

    pyProcess.stdout.on('data', (chunk) => {
        stdoutData += chunk.toString();
    });

    pyProcess.stderr.on('data', (chunk) => {
        stderrData += chunk.toString();
    });

    pyProcess.on('error', (err) => {
        console.error(`[${reqId}] spawn error:`, err.message);
        finish(500, { ok: false, reqId, error: 'Failed to start notifier.' });
    });

    pyProcess.stdin.on('error', (err) => {
        console.error(`[${reqId}] stdin error:`, err.message);
        finish(500, { ok: false, reqId, error: 'Failed to send input to notifier.' });
    });

    pyProcess.on('close', (code, signal) => {
        const out = stdoutData.trim();
        const errText = stderrData.trim();

        if (errText) {
            console.warn(`[${reqId}] stderr:`, errText);
        }

        if (code !== 0) {
            return finish(502, {
                ok: false,
                reqId,
                error: 'Webhook delivery failed.',
                details: errText || `Exited with code ${code} (${signal || 'none'})`
            });
        }

        if (!out) {
            return finish(502, { ok: false, reqId, error: 'No delivery confirmation from notifier.' });
        }

        return finish(200, { ok: true, reqId, output: out });
    });

    pyProcess.stdin.write(message.trim().slice(0, 1500));
    pyProcess.stdin.end();
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
});
