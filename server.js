const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" }
});

app.use(express.static(path.join(__dirname, 'public')));

const rooms = {}; // { roomCode: { players: [], gameState, prompt, etc } }

// Lista inicial de palavras em português (você pode aumentar depois)
const dicionario = new Set([
  "casa","carro","bomba","quente","frio","agua","fogo","terra","vento","computador",
  "internet","telefone","amigo","familia","escola","trabalho","banana","maca","laranja",
  "abacaxi","morango","cachorro","gato","cavalo","brasil","rio","floresta","montanha",
  "praia","sol","lua","noite","dia","jogo","palavra","bomba","tempo","vida","perder",
  "ganhar","chat","owner","admin","sala","jogador","explodir","rapido","devagar"
  // Adicione mais palavras aqui ou carregue de um arquivo depois
]);

const ADMINS = ["wyllow.zz", "vzresenhuda"];

function gerarPrompt() {
  const letras = "abcdefghijklmnopqrstuvwxyz".split('');
  const tamanho = Math.random() > 0.6 ? 3 : 2;
  let prompt = "";
  for (let i = 0; i < tamanho; i++) {
    prompt += letras[Math.floor(Math.random() * letras.length)].toUpperCase();
  }
  return prompt;
}

io.on('connection', (socket) => {
  console.log('Jogador conectado:', socket.id);

  socket.on('createRoom', (nick) => {
    const roomCode = Math.random().toString(36).substring(2, 8).toUpperCase();
    rooms[roomCode] = {
      players: [],
      currentPrompt: "",
      timer: null,
      round: 0,
      isPlaying: false
    };
    joinRoom(socket, roomCode, nick);
    socket.emit('roomCreated', roomCode);
  });

  socket.on('joinRoom', (data) => { // data = {roomCode, nick}
    const { roomCode, nick } = data;
    if (rooms[roomCode]) {
      joinRoom(socket, roomCode, nick);
    } else {
      socket.emit('error', 'Sala não encontrada');
    }
  });

  function joinRoom(socket, roomCode, nick) {
    socket.roomCode = roomCode;
    socket.nick = nick || "Jogador" + Math.floor(Math.random()*1000);

    if (!rooms[roomCode].players.find(p => p.id === socket.id)) {
      rooms[roomCode].players.push({
        id: socket.id,
        nick: socket.nick,
        vidas: 3,
        isAdmin: ADMINS.includes(socket.nick.toLowerCase())
      });
    }

    socket.join(roomCode);
    io.to(roomCode).emit('updatePlayers', rooms[roomCode].players);
    socket.emit('joinedRoom', { roomCode, nick: socket.nick });
  }

  socket.on('startGame', (roomCode) => {
    const room = rooms[roomCode];
    if (!room) return;
    room.isPlaying = true;
    room.round = 0;
    nextRound(roomCode);
  });

  function nextRound(roomCode) {
    const room = rooms[roomCode];
    if (!room || !room.isPlaying) return;

    room.currentPrompt = gerarPrompt();
    room.round++;

    // Diminui tempo a cada rodada (máximo dificuldade)
    const tempoBase = Math.max(8, 15 - Math.floor(room.round / 3));

    io.to(roomCode).emit('newPrompt', {
      prompt: room.currentPrompt,
      tempo: tempoBase
    });

    // Timer simples no servidor (pode melhorar depois)
    setTimeout(() => {
      if (room.isPlaying) {
        // Se ninguém respondeu, próxima rodada ou explode alguém
        nextRound(roomCode);
      }
    }, tempoBase * 1000);
  }

  socket.on('submitWord', (data) => {
    const { roomCode, word } = data;
    const room = rooms[roomCode];
    if (!room || !room.currentPrompt) return;

    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;

    const palavraLower = word.toLowerCase().trim();
    const promptLower = room.currentPrompt.toLowerCase();

    if (palavraLower.includes(promptLower) && dicionario.has(palavraLower)) {
      // Palavra válida
      io.to(roomCode).emit('wordAccepted', {
        nick: socket.nick,
        word: word
      });
      nextRound(roomCode); // próxima rodada
    } else {
      socket.emit('wordRejected', 'Palavra inválida ou não contém o prompt');
    }
  });

  socket.on('chatMessage', (data) => {
    if (socket.roomCode) {
      io.to(socket.roomCode).emit('chatMessage', {
        nick: socket.nick,
        message: data.message,
        isAdmin: ADMINS.includes(socket.nick.toLowerCase())
      });
    }
  });

  socket.on('disconnect', () => {
    if (socket.roomCode && rooms[socket.roomCode]) {
      rooms[socket.roomCode].players = rooms[socket.roomCode].players.filter(p => p.id !== socket.id);
      io.to(socket.roomCode).emit('updatePlayers', rooms[socket.roomCode].players);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Servidor rodando na porta ${PORT}`);
  console.log(`Acesse: http://localhost:${PORT}`);
});
