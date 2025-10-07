// Basic Express server setup
const express = require('express');
const http = require('http');

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 3000;

// Basic route
app.get('/', (req, res) => {
  res.send('<h1>Tic-Tac-Toe Server Running</h1>');
});

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});