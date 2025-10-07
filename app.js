
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;

// Serve static files
app.use(express.static('static'));

// Basic route for health check
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Statistics API endpoint
app.get('/api/stats', (req, res) => {
  const now = new Date();
  const uptime = Math.floor((now - gameStats.serverStartTime) / 1000);
  
  res.json({
    ...gameStats,
    activeGames: activeGames.size,
    connectedUsers: connectedUsers.size,
    waitingPlayers: waitingPlayers.length,
    serverUptime: uptime,
    memoryUsage: process.memoryUsage(),
    timestamp: now.toISOString()
  });
});

// Active games API endpoint
app.get('/api/games', (req, res) => {
  const games = Array.from(activeGames.entries()).map(([roomId, game]) => {
    const player1Name = connectedUsers.get(game.player1)?.name || 'Unknown';
    const player2Name = connectedUsers.get(game.player2)?.name || 'Unknown';
    
    return {
      roomId,
      status: game.status,
      players: [player1Name, player2Name],
      createdAt: game.createdAt,
      finishedAt: game.finishedAt || null,
      duration: game.finishedAt ? 
        Math.floor((game.finishedAt - game.createdAt) / 1000) : 
        Math.floor((new Date() - game.createdAt) / 1000)
    };
  });
  
  res.json(games);
});

// Performance monitoring endpoint
app.get('/api/performance', (req, res) => {
  const memUsage = process.memoryUsage();
  const cpuUsage = process.cpuUsage();
  
  res.json({
    memory: {
      rss: Math.round(memUsage.rss / 1024 / 1024) + ' MB',
      heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024) + ' MB',
      heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024) + ' MB',
      external: Math.round(memUsage.external / 1024 / 1024) + ' MB'
    },
    cpu: {
      user: cpuUsage.user,
      system: cpuUsage.system
    },
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

// Game state management
const waitingPlayers = [];
const activeGames = new Map(); // roomId -> game data
const connectedUsers = new Map(); // socket.id -> user data
const gameStats = {
  totalGames: 0,
  activeGames: 0,
  totalMoves: 0,
  completedGames: 0,
  serverStartTime: new Date(),
  averageGameDuration: 0,
  peakConcurrentUsers: 0
};

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log('A user connected:', socket.id);
  
  // Initialize user
  connectedUsers.set(socket.id, {
    id: socket.id,
    name: `Player${socket.id.substring(0, 4)}`,
    status: 'connected',
    roomId: null,
    lastActivity: new Date(),
    connectTime: new Date()
  });

  // Update peak concurrent users
  if (connectedUsers.size > gameStats.peakConcurrentUsers) {
    gameStats.peakConcurrentUsers = connectedUsers.size;
  }

  // Send initial connection data
  socket.emit('connected', {
    playerId: socket.id,
    playerName: `Player${socket.id.substring(0, 4)}`
  });

  // Handle matchmaking
  socket.on('joinQueue', () => {
    console.log('Player joined queue:', socket.id);
    
    const user = connectedUsers.get(socket.id);
    if (!user) {
      socket.emit('error', { message: 'User not found' });
      return;
    }

    // Check if already in a game
    if (user.roomId) {
      socket.emit('error', { message: 'Already in a game' });
      return;
    }

    if (waitingPlayers.includes(socket.id)) {
      socket.emit('error', { message: 'Already in matchmaking queue' });
      return;
    }
    
    waitingPlayers.push(socket.id);
    socket.emit('queueJoined', { message: 'Joined matchmaking queue' });
    
    // Try to match players
    if (waitingPlayers.length >= 2) {
      const player1Id = waitingPlayers.shift();
      const player2Id = waitingPlayers.shift();
      
      createGame(player1Id, player2Id);
    }
  });

  // Handle game moves
  socket.on('makeMove', (data) => {
    handleMove(socket.id, data);
  });

  // Handle statistics request
  socket.on('getStats', () => {
    socket.emit('statsUpdate', {
      ...gameStats,
      activeGames: activeGames.size,
      connectedUsers: connectedUsers.size,
      waitingPlayers: waitingPlayers.length
    });
  });

  // Handle room list request
  // Handle room list request
  socket.on('getRooms', () => {
    const rooms = Array.from(activeGames.entries()).map(([roomId, game]) => {
      const player1Name = connectedUsers.get(game.player1)?.name || 'Unknown';
      const player2Name = connectedUsers.get(game.player2)?.name || 'Unknown';
      
      return {
        roomId,
        status: game.status,
        players: [player1Name, player2Name],
        spectatorCount: io.sockets.adapter.rooms.get(roomId)?.size - 2 || 0,
        createdAt: game.createdAt
      };
    });
    
    socket.emit('roomsUpdate', rooms);
  });

  // Handle ping for connection health
  socket.on('ping', () => {
    const user = connectedUsers.get(socket.id);
    if (user) {
      user.lastActivity = new Date();
    }
    socket.emit('pong');
  });

  // Handle reconnection to existing game
  socket.on('reconnectToGame', (data) => {
    const { roomId } = data;
    const game = activeGames.get(roomId);
    
    if (!game) {
      socket.emit('reconnectError', 'Game not found');
      return;
    }

    if (game.player1 === socket.id || game.player2 === socket.id) {
      // Rejoin the game room
      socket.join(roomId);
      const user = connectedUsers.get(socket.id);
      if (user) {
        user.roomId = roomId;
      }
      
      // Send current game state
      sendGameUpdate(roomId);
      socket.emit('reconnectSuccess', 'Reconnected to game');
    } else {
      socket.emit('reconnectError', 'Not a player in this game');
    }
  });

  // Handle play again request
  socket.on('playAgain', (data) => {
    handlePlayAgain(socket.id, data.roomId);
  });

  // Handle leave room request
  socket.on('leaveRoom', (data) => {
    handleLeaveRoom(socket.id, data.roomId);
  });

  // Handle chat messages
  socket.on('chatMessage', (data) => {
    handleChatMessage(socket.id, data);
  });

  // Handle private room creation
  socket.on('createPrivateRoom', () => {
    handleCreatePrivateRoom(socket.id);
  });

  // Handle joining private room
  socket.on('joinPrivateRoom', (data) => {
    handleJoinPrivateRoom(socket.id, data.roomCode);
  });

  // Handle spectating specific room
  socket.on('spectateRoom', (data) => {
    handleSpectateRoom(socket.id, data.roomId);
  });

  // Handle spectating random game
  socket.on('spectateRandom', () => {
    handleSpectateRandom(socket.id);
  });

  // Handle disconnection
  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
    
    // Remove from waiting queue
    const queueIndex = waitingPlayers.indexOf(socket.id);
    if (queueIndex > -1) {
      waitingPlayers.splice(queueIndex, 1);
    }
    
    // Handle game disconnection
    const user = connectedUsers.get(socket.id);
    if (user && user.roomId) {
      handleGameDisconnection(socket.id, user.roomId);
    }
    
    connectedUsers.delete(socket.id);
  });
});

// Handle private room creation
function handleCreatePrivateRoom(socketId) {
  const user = connectedUsers.get(socketId);
  if (!user) {
    return;
  }

  // Check if already in a room
  if (user.roomId) {
    const socket = io.sockets.sockets.get(socketId);
    socket.emit('error', { message: 'Already in a room' });
    return;
  }

  const roomCode = generatePrivateRoomCode();
  const gameData = {
    roomId: roomCode,
    roomCode: roomCode,
    player1: socketId,
    player2: null,
    board: Array(9).fill(null),
    currentTurn: null,
    status: 'waiting',
    isPrivate: true,
    createdAt: new Date()
  };

  activeGames.set(roomCode, gameData);
  user.roomId = roomCode;
  user.isHost = true;

  const socket = io.sockets.sockets.get(socketId);
  if (socket) {
    socket.join(roomCode);
    socket.emit('privateRoomCreated', {
      roomCode: roomCode,
      message: 'Private room created! Share this code with your friend.'
    });
  }

  console.log(`Private room created: ${roomCode} by ${socketId}`);
}

// Handle joining private room
function handleJoinPrivateRoom(socketId, roomCode) {
  const user = connectedUsers.get(socketId);
  const socket = io.sockets.sockets.get(socketId);
  
  if (!user || !socket) {
    return;
  }

  if (user.roomId) {
    socket.emit('error', { message: 'Already in a room' });
    return;
  }

  const game = activeGames.get(roomCode);
  if (!game) {
    socket.emit('joinPrivateRoomError', 'Room not found');
    return;
  }

  if (!game.isPrivate) {
    socket.emit('joinPrivateRoomError', 'Not a private room');
    return;
  }

  if (game.status !== 'waiting') {
    socket.emit('joinPrivateRoomError', 'Room is not available');
    return;
  }

  if (game.player2) {
    socket.emit('joinPrivateRoomError', 'Room is full');
    return;
  }

  // Join the private room
  game.player2 = socketId;
  game.currentTurn = game.player1; // Player 1 starts
  game.status = 'playing';
  
  user.roomId = roomCode;
  socket.join(roomCode);

  // Update statistics
  gameStats.totalGames++;
  gameStats.activeGames++;

  // Send game start to both players
  sendGameUpdate(roomCode);

  console.log(`Player ${socketId} joined private room ${roomCode}`);
}

// Generate private room code
function generatePrivateRoomCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

// Handle spectating specific room
function handleSpectateRoom(socketId, roomId) {
  const game = activeGames.get(roomId);
  
  if (!game) {
    const socket = io.sockets.sockets.get(socketId);
    if (socket) {
      socket.emit('spectateError', 'Room not found');
    }
    return;
  }

  if (game.status !== 'playing') {
    const socket = io.sockets.sockets.get(socketId);
    if (socket) {
      socket.emit('spectateError', 'Game is not active');
    }
    return;
  }

  const socket = io.sockets.sockets.get(socketId);
  if (socket) {
    socket.join(roomId);
    
    // Update user data
    const user = connectedUsers.get(socketId);
    if (user) {
      user.roomId = roomId;
      user.isSpectator = true;
    }

    // Send current game state to spectator with enhanced info
    sendSpectatorUpdate(socketId, roomId);

    console.log(`Player ${socketId} is now spectating game ${roomId}`);
  }
}

// Create a new game between two players
function createGame(player1Id, player2Id) {
  const roomId = generateRoomId();
  
  const gameData = {
    roomId,
    player1: player1Id,
    player2: player2Id,
    board: Array(9).fill(null),
    currentTurn: player1Id, // Player 1 starts
    status: 'playing',
    createdAt: new Date()
  };
  
  activeGames.set(roomId, gameData);
  
  // Update statistics
  gameStats.totalGames++;
  gameStats.activeGames++;
  
  // Update user data
  connectedUsers.get(player1Id).roomId = roomId;
  connectedUsers.get(player2Id).roomId = roomId;
  
  // Join socket rooms
  const player1Socket = io.sockets.sockets.get(player1Id);
  const player2Socket = io.sockets.sockets.get(player2Id);
  
  if (player1Socket) player1Socket.join(roomId);
  if (player2Socket) player2Socket.join(roomId);
  
  // Send game start to both players
  sendGameUpdate(roomId);
  
  console.log(`Game created: ${roomId} with players ${player1Id} and ${player2Id}`);
}

// Handle player moves
function handleMove(socketId, moveData) {
  const user = connectedUsers.get(socketId);
  const socket = io.sockets.sockets.get(socketId);
  
  if (!user || !socket) {
    return;
  }

  if (!moveData || !moveData.roomId) {
    socket.emit('moveError', 'Invalid move data');
    return;
  }

  const game = activeGames.get(moveData.roomId);
  if (!game) {
    socket.emit('moveError', 'Game not found');
    return;
  }

  if (game.status !== 'playing') {
    socket.emit('moveError', 'Game is not active');
    return;
  }
  
  // Validate it's the player's turn
  if (game.currentTurn !== socketId) {
    socket.emit('moveError', 'Not your turn');
    return;
  }

  // Check if player belongs to this game
  if (game.player1 !== socketId && game.player2 !== socketId) {
    socket.emit('moveError', 'You are not a player in this game');
    return;
  }
  
  // Validate move
  const { index } = moveData;
  if (typeof index !== 'number' || index < 0 || index > 8) {
    socket.emit('moveError', 'Invalid move position');
    return;
  }

  if (game.board[index] !== null) {
    socket.emit('moveError', 'Position already taken');
    return;
  }
  
  // Make the move
  const symbol = game.player1 === socketId ? 'X' : 'O';
  game.board[index] = symbol;
  
  // Update move statistics
  gameStats.totalMoves++;
  
  // Check for win/draw
  const gameResult = checkWinner(game.board);
  if (gameResult) {
    game.status = 'finished';
    game.result = gameResult;
    game.winner = gameResult.winner;
    game.winningLine = gameResult.winningLine;
    game.finishedAt = new Date();
    gameStats.completedGames++;
    gameStats.activeGames--;
    
    // Calculate average game duration
    const gameDuration = (game.finishedAt - game.createdAt) / 1000; // seconds
    gameStats.averageGameDuration = 
      (gameStats.averageGameDuration * (gameStats.completedGames - 1) + gameDuration) / gameStats.completedGames;
  } else {
    // Switch turns
    game.currentTurn = game.currentTurn === game.player1 ? game.player2 : game.player1;
  }
  
  // Send update to all players in room
  sendGameUpdate(moveData.roomId);
}

// Send game state update to all players and spectators in room
function sendGameUpdate(roomId) {
  const game = activeGames.get(roomId);
  if (!game) return;
  
  const player1Name = connectedUsers.get(game.player1)?.name || 'Player 1';
  const player2Name = game.player2 ? (connectedUsers.get(game.player2)?.name || 'Player 2') : 'Waiting...';
  
  // Send to player 1
  const player1Socket = io.sockets.sockets.get(game.player1);
  if (player1Socket) {
    player1Socket.emit('gameUpdate', {
      board: game.board,
      isMyTurn: game.currentTurn === game.player1,
      mySymbol: 'X',
      gameStatus: game.status,
      roomId: roomId,
      winner: game.winner,
      winningLine: game.winningLine,
      opponent: player2Name,
      isPrivate: game.isPrivate,
      roomCode: game.roomCode
    });
  }
  
  // Send to player 2
  if (game.player2) {
    const player2Socket = io.sockets.sockets.get(game.player2);
    if (player2Socket) {
      player2Socket.emit('gameUpdate', {
        board: game.board,
        isMyTurn: game.currentTurn === game.player2,
        mySymbol: 'O',
        gameStatus: game.status,
        roomId: roomId,
        winner: game.winner,
        winningLine: game.winningLine,
        opponent: player1Name,
        isPrivate: game.isPrivate,
        roomCode: game.roomCode
      });
    }
  }
  
  // Send updates to all spectators in the room
  sendSpectatorUpdatesInRoom(roomId);
}

// Send spectator-specific update
function sendSpectatorUpdate(socketId, roomId) {
  const game = activeGames.get(roomId);
  const socket = io.sockets.sockets.get(socketId);
  
  if (!game || !socket) return;
  
  const player1Name = connectedUsers.get(game.player1)?.name || 'Player 1';
  const player2Name = game.player2 ? (connectedUsers.get(game.player2)?.name || 'Player 2') : 'Waiting...';
  const currentPlayerName = game.currentTurn === game.player1 ? player1Name : player2Name;
  
  socket.emit('spectateUpdate', {
    board: game.board,
    gameStatus: game.status,
    roomId: roomId,
    isSpectator: true,
    player1: player1Name,
    player2: player2Name,
    currentTurn: currentPlayerName,
    winner: game.winner,
    winningLine: game.winningLine,
    isPrivate: game.isPrivate,
    roomCode: game.roomCode,
    moves: game.board.filter(cell => cell !== null).length
  });
}

// Send updates to all spectators in a room
function sendSpectatorUpdatesInRoom(roomId) {
  const room = io.sockets.adapter.rooms.get(roomId);
  const game = activeGames.get(roomId);
  
  if (!room || !game) return;
  
  room.forEach(socketId => {
    const user = connectedUsers.get(socketId);
    if (user && user.isSpectator && socketId !== game.player1 && socketId !== game.player2) {
      sendSpectatorUpdate(socketId, roomId);
    }
  });
}

// Handle game disconnection
function handleGameDisconnection(socketId, roomId) {
  const game = activeGames.get(roomId);
  if (!game) return;
  
  // Mark game as abandoned
  game.status = 'abandoned';
  game.finishedAt = new Date();
  gameStats.activeGames--;
  
  // Notify remaining player
  const remainingPlayerId = game.player1 === socketId ? game.player2 : game.player1;
  const remainingSocket = io.sockets.sockets.get(remainingPlayerId);
  
  if (remainingSocket) {
    remainingSocket.emit('gameUpdate', {
      gameStatus: 'abandoned',
      message: 'Opponent disconnected'
    });
    
    // Clear remaining player's room
    const remainingUser = connectedUsers.get(remainingPlayerId);
    if (remainingUser) {
      remainingUser.roomId = null;
      remainingUser.isSpectator = false;
    }
  }
  
  // Notify spectators
  io.to(roomId).emit('gameUpdate', {
    gameStatus: 'abandoned',
    message: 'Game ended - Player disconnected'
  });
  
  // Clean up game after delay to allow notifications
  setTimeout(() => {
    cleanupGame(roomId);
  }, 2000);
}

// Handle play again request
function handlePlayAgain(socketId, roomId) {
  const game = activeGames.get(roomId);
  const user = connectedUsers.get(socketId);
  
  if (!game || !user) {
    return;
  }

  // Only players can request play again
  if (game.player1 !== socketId && game.player2 !== socketId) {
    const socket = io.sockets.sockets.get(socketId);
    if (socket) {
      socket.emit('playAgainError', 'Only players can request play again');
    }
    return;
  }

  // Initialize play again votes if not exists
  if (!game.playAgainVotes) {
    game.playAgainVotes = new Set();
  }

  // Add vote
  game.playAgainVotes.add(socketId);

  const socket = io.sockets.sockets.get(socketId);
  if (socket) {
    socket.emit('playAgainVoted', 'Your vote recorded');
  }

  // Notify all players about the vote
  io.to(roomId).emit('playAgainStatus', {
    votes: game.playAgainVotes.size,
    needed: 2,
    voters: Array.from(game.playAgainVotes).map(id => connectedUsers.get(id)?.name || 'Unknown')
  });

  // If both players voted, start new game
  if (game.playAgainVotes.size >= 2) {
    restartGame(roomId);
  }

  console.log(`Play again vote from ${socketId} in room ${roomId} (${game.playAgainVotes.size}/2)`);
}

// Restart game in same room
function restartGame(roomId) {
  const game = activeGames.get(roomId);
  if (!game) return;

  // Reset game state but keep players and room
  game.board = Array(9).fill(null);
  game.currentTurn = game.player1; // Player 1 always starts
  game.status = 'playing';
  game.winner = null;
  game.winningLine = null;
  game.result = null;
  game.playAgainVotes = new Set();
  game.createdAt = new Date(); // Reset game start time
  delete game.finishedAt;

  // Update statistics
  gameStats.totalGames++;
  gameStats.activeGames++;

  // Notify all participants
  io.to(roomId).emit('gameRestarted', {
    message: 'New game started!',
    roomId: roomId
  });

  // Send fresh game state
  sendGameUpdate(roomId);
  sendSpectatorUpdatesInRoom(roomId);

  console.log(`Game restarted in room ${roomId}`);
}

// Handle leave room request
function handleLeaveRoom(socketId, roomId) {
  const game = activeGames.get(roomId);
  const user = connectedUsers.get(socketId);
  const socket = io.sockets.sockets.get(socketId);
  
  if (!user || !socket) return;

  // Leave the socket room
  socket.leave(roomId);
  
  // If user is a spectator, just remove them
  if (user.isSpectator) {
    user.roomId = null;
    user.isSpectator = false;
    socket.emit('leftRoom', 'Left spectator mode');
    console.log(`Spectator ${socketId} left room ${roomId}`);
    return;
  }

  // If user is a player, handle game abandonment
  if (game && (game.player1 === socketId || game.player2 === socketId)) {
    handleGameDisconnection(socketId, roomId);
  }

  // Clear user room data
  user.roomId = null;
  user.isSpectator = false;
  
  socket.emit('leftRoom', 'Left room successfully');
  console.log(`Player ${socketId} left room ${roomId}`);
}

// Clean up finished or abandoned games
function cleanupGame(roomId) {
  const game = activeGames.get(roomId);
  if (!game) return;
  
  // Don't cleanup if there are active spectators or if game just finished (give time for play again)
  const room = io.sockets.adapter.rooms.get(roomId);
  if (room && room.size > 0 && game.status === 'finished') {
    // Keep game alive for spectators and play again, but set cleanup timer
    setTimeout(() => {
      const currentRoom = io.sockets.adapter.rooms.get(roomId);
      if (!currentRoom || currentRoom.size === 0) {
        forceCleanupGame(roomId);
      }
    }, 300000); // 5 minutes
    return;
  }
  
  forceCleanupGame(roomId);
}

// Force cleanup of game
function forceCleanupGame(roomId) {
  const game = activeGames.get(roomId);
  if (!game) return;
  
  // Remove all sockets from room
  const room = io.sockets.adapter.rooms.get(roomId);
  if (room) {
    room.forEach(socketId => {
      const socket = io.sockets.sockets.get(socketId);
      if (socket) {
        socket.leave(roomId);
        socket.emit('roomClosed', 'Room has been closed');
        const user = connectedUsers.get(socketId);
        if (user && user.roomId === roomId) {
          user.roomId = null;
          user.isSpectator = false;
        }
      }
    });
  }
  
  // Delete game data
  activeGames.delete(roomId);
  console.log(`Force cleaned up game: ${roomId}`);
}

// Periodic cleanup of old finished games
setInterval(() => {
  const now = new Date();
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  
  for (const [roomId, game] of activeGames.entries()) {
    if (game.status === 'finished' && game.finishedAt && game.finishedAt < oneHourAgo) {
      cleanupGame(roomId);
    }
  }
}, 5 * 60 * 1000); // Run every 5 minutes

// Handle spectate random request
function handleSpectateRandom(socketId) {
  // Find an active game to spectate
  const activeGameIds = Array.from(activeGames.keys());
  const playingGames = activeGameIds.filter(roomId => 
    activeGames.get(roomId).status === 'playing'
  );

  if (playingGames.length === 0) {
    const socket = io.sockets.sockets.get(socketId);
    if (socket) {
      socket.emit('spectateError', 'No active games to spectate');
    }
    return;
  }

  // Join a random active game as spectator
  const randomGameId = playingGames[Math.floor(Math.random() * playingGames.length)];
  const socket = io.sockets.sockets.get(socketId);
  
  if (socket) {
    socket.join(randomGameId);
    
    // Update user data
    const user = connectedUsers.get(socketId);
    if (user) {
      user.roomId = randomGameId;
      user.isSpectator = true;
    }

    // Send current game state to spectator
    const game = activeGames.get(randomGameId);
    socket.emit('spectateUpdate', {
      board: game.board,
      gameStatus: game.status,
      roomId: randomGameId,
      isSpectator: true,
      player1: connectedUsers.get(game.player1)?.name || 'Player 1',
      player2: connectedUsers.get(game.player2)?.name || 'Player 2',
      currentTurn: game.currentTurn === game.player1 ? 'Player 1' : 'Player 2'
    });

    console.log(`Player ${socketId} is now spectating game ${randomGameId}`);
  }
}

// Handle chat messages
function handleChatMessage(socketId, data) {
  const user = connectedUsers.get(socketId);
  if (!user || !user.roomId || !data.message) {
    return;
  }

  const game = activeGames.get(user.roomId);
  if (!game || game.status !== 'playing') {
    return;
  }

  // Broadcast message to all players in room
  io.to(user.roomId).emit('chatMessage', {
    sender: user.name,
    message: data.message.substring(0, 100), // Limit message length
    timestamp: new Date().toISOString(),
    isOwn: false
  });

  // Send back to sender with isOwn: true
  const senderSocket = io.sockets.sockets.get(socketId);
  if (senderSocket) {
    senderSocket.emit('chatMessage', {
      sender: 'You',
      message: data.message.substring(0, 100),
      timestamp: new Date().toISOString(),
      isOwn: true
    });
  }

  console.log(`Chat message in ${user.roomId} from ${user.name}: ${data.message}`);
}

// Utility functions
function generateRoomId() {
  return Math.random().toString(36).substring(2, 8);
}

function checkWinner(board) {
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], // rows
    [0, 3, 6], [1, 4, 7], [2, 5, 8], // columns
    [0, 4, 8], [2, 4, 6] // diagonals
  ];
  
  // Check for winning lines
  for (let line of lines) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return {
        winner: board[a],
        winningLine: [a, b, c],
        type: 'win'
      };
    }
  }
  
  // Check for draw (all cells filled, no winner)
  if (board.every(cell => cell !== null)) {
    return {
      winner: 'DRAW',
      winningLine: null,
      type: 'draw'
    };
  }
  
  // Game continues
  return null;
}

server.listen(PORT, () => {
  console.log(`🎮 Tic-Tac-Toe Server running on http://localhost:${PORT}`);
  console.log(`📊 Statistics available at http://localhost:${PORT}/api/stats`);
  console.log(`🎯 Active games at http://localhost:${PORT}/api/games`);
  console.log(`⚡ Performance metrics at http://localhost:${PORT}/api/performance`);
  console.log(`💚 Health check at http://localhost:${PORT}/health`);
  console.log(`\n🚀 Ready for multiplayer Tic-Tac-Toe action!`);
});