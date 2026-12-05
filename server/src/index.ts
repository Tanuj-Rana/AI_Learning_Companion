import cors from 'cors';
import express from 'express';

const app = express();
const port = Number(process.env.PORT) || 3001;
const clientOrigin = process.env.CLIENT_ORIGIN;

app.use(
  cors(
    clientOrigin
      ? { origin: clientOrigin }
      : undefined
  )
);
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.listen(port, () => {
  console.log(`TRACE server listening on port ${port}`);
});
