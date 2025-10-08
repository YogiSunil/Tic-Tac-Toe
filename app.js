
const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;

// Admin Configuration
const ADMIN_PASSWORD = 'admin123'; // Change this to a secure password!
const ADMIN_SESSION_TIMEOUT = 24 * 60 * 60 * 1000; // 24 hours
const adminSessions = new Map(); // sessionId -> { createdAt, isAdmin: true }

// AI Bot Configuration  
const AI_BOT_DELAY = 300; // Bot thinking delay in milliseconds (very fast for testing)
const AI_BOT_NAMES = ['AI Bot', 'Computer', 'SmartBot', 'CyberPlayer', 'AIChampion'];
const AI_DIFFICULTY = 'medium'; // easy, medium, hard

// Middleware
app.use(express.static('static'));
app.use(express.json());

// Admin Authentication Functions
function generateSessionId() {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

function isValidAdminSession(sessionId) {
  const session = adminSessions.get(sessionId);
  if (!session) return false;
  
  // Check if session expired
  if (Date.now() - session.createdAt > ADMIN_SESSION_TIMEOUT) {
    adminSessions.delete(sessionId);
    return false;
  }
  
  return session.isAdmin;
}

function requireAdmin(req, res, next) {
  const sessionId = req.get('Admin-Session') || req.query.adminSession;
  
  if (!sessionId || !isValidAdminSession(sessionId)) {
    // Check if it's an API request or browser request
    const acceptHeader = req.get('Accept') || '';
    const isApiRequest = req.query.api === 'true' || 
                        acceptHeader.includes('application/json') ||
                        req.get('User-Agent')?.includes('curl') ||
                        req.get('User-Agent')?.includes('Postman');
    
    if (isApiRequest) {
      return res.status(401).json({ 
        error: 'Admin authentication required',
        message: 'Please login as admin to access this resource'
      });
    } else {
      // Redirect browser requests to admin login
      return res.redirect('/admin?redirect=' + encodeURIComponent(req.originalUrl));
    }
  }
  
  // Add session to request for use in response
  req.adminSession = sessionId;
  next();
}

// Admin login endpoint
app.post('/admin/login', (req, res) => {
  const { password } = req.body;
  
  if (password === ADMIN_PASSWORD) {
    const sessionId = generateSessionId();
    adminSessions.set(sessionId, {
      createdAt: Date.now(),
      isAdmin: true
    });
    
    res.json({
      success: true,
      sessionId: sessionId,
      message: 'Admin login successful',
      expiresIn: ADMIN_SESSION_TIMEOUT
    });
  } else {
    res.status(401).json({
      success: false,
      error: 'Invalid admin password'
    });
  }
});

// Admin logout endpoint
app.post('/admin/logout', (req, res) => {
  const sessionId = req.get('Admin-Session') || req.body.sessionId;
  if (sessionId) {
    adminSessions.delete(sessionId);
  }
  res.json({ success: true, message: 'Logged out successfully' });
});

// Admin login page
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'static', 'admin.html'));
});

// Public Player Stats API endpoint - No authentication required
app.get('/api/player-stats', (req, res) => {
  let playerId = req.query.playerId;
  
  // If no playerId provided, try to get from session or connected users
  if (!playerId) {
    // For now, we'll still require playerId but in the future we could use sessions
    return res.status(400).json({ 
      error: 'Player ID is required',
      message: 'Please provide a playerId parameter'
    });
  }
  
  const playerData = playerStats.get(playerId);
  
  // If player doesn't exist in stats, check if they're currently connected
  let isNewPlayer = false;
  let playerName = `Player${playerId.substring(playerId.length - 4)}`;
  
  if (!playerData) {
    // Check if player is currently connected using persistent ID
    const connectedPlayer = Array.from(connectedUsers.values()).find(user => 
      user.persistentId === playerId || user.id === playerId || 
      user.name.includes(playerId.substring(Math.max(0, playerId.length - 4)))
    );
    
    if (connectedPlayer) {
      playerName = connectedPlayer.name;
      isNewPlayer = true;
    } else {
      return res.status(404).json({ 
        error: 'Player not found',
        message: 'No statistics found for this player ID. Make sure you have the correct Player ID and have played at least one game.'
      });
    }
  }
  
  if (isNewPlayer) {
    // Return default stats for new player
    const rankings = getPlayerRankings();
    return res.json({
      player: {
        playerId: playerId,
        playerName: playerName,
        rank: rankings.length + 1,
        gamesPlayed: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        totalMoves: 0,
        averageMovesPerGame: 0,
        winRate: 0,
        firstJoined: new Date(),
        lastPlayed: null,
        longestWinStreak: 0,
        currentWinStreak: 0,
        fastestWin: null,
        longestGame: null,
        rankPoints: 1000,
        gamesAgainstAI: 0,
        winsAgainstAI: 0,
        opponentsDefeatedCount: 0,
        betterThanPercent: 0
      },
      rankings: {
        totalPlayers: rankings.length,
        playerRank: rankings.length + 1,
        topPlayers: rankings.slice(0, 5)
      },
      serverInfo: {
        totalGames: gameStats.totalGames,
        averageWinRate: rankings.length > 0 ? 
          rankings.reduce((sum, p) => sum + p.winRate, 0) / rankings.length : 0
      },
      isNewPlayer: true
    });
  }
  
  // Get player's rank
  const rankings = getPlayerRankings();
  const playerRanking = rankings.find(p => p.playerId === playerId);
  
  if (!playerRanking) {
    return res.status(404).json({ 
      error: 'Player ranking not found',
      message: 'Player has not played enough games to be ranked'
    });
  }
  
  // Calculate percentile
  const betterThanPercent = rankings.length > 1 ? 
    ((rankings.length - playerRanking.rank) / (rankings.length - 1)) * 100 : 100;
  
  const response = {
    player: {
      ...playerRanking,
      betterThanPercent: Math.round(betterThanPercent),
      opponentsDefeated: playerRanking.opponentsDefeatedCount // Use the count instead of Set
    },
    rankings: {
      totalPlayers: rankings.length,
      playerRank: playerRanking.rank,
      topPlayers: rankings.slice(0, 5) // Top 5 for comparison
    },
    serverInfo: {
      totalGames: gameStats.totalGames,
      averageWinRate: rankings.length > 0 ? 
        rankings.reduce((sum, p) => sum + p.winRate, 0) / rankings.length : 0
    }
  };
  
  res.json(response);
});

// Public Leaderboard API endpoint - No authentication required (limited data)
app.get('/api/leaderboard-public', (req, res) => {
  const rankings = getPlayerRankings();
  const limit = Math.min(parseInt(req.query.limit) || 10, 50); // Max 50 players
  
  const publicLeaderboard = rankings.slice(0, limit).map(player => ({
    rank: player.rank,
    playerName: player.playerName,
    gamesPlayed: player.gamesPlayed,
    wins: player.wins,
    winRate: Math.round(player.winRate * 10) / 10, // Round to 1 decimal
    rankPoints: player.rankPoints,
    currentWinStreak: player.currentWinStreak
  }));
  
  res.json({
    leaderboard: publicLeaderboard,
    totalPlayers: rankings.length,
    lastUpdated: new Date().toISOString()
  });
});

// Public API endpoint for basic server info (no authentication required)
app.get('/api/public', (req, res) => {
  const now = new Date();
  const uptime = Math.floor((now - gameStats.serverStartTime) / 1000);
  
  // Check if it's an API request or browser request
  const acceptHeader = req.get('Accept') || '';
  const isApiRequest = req.query.api === 'true' || 
                      acceptHeader.includes('application/json') ||
                      req.get('User-Agent')?.includes('curl') ||
                      req.get('User-Agent')?.includes('Postman');
  
  const publicData = {
    serverStatus: 'online',
    totalGames: gameStats.totalGames,
    activeGames: activeGames.size,
    connectedPlayers: connectedUsers.size,
    serverUptime: uptime,
    timestamp: now.toISOString(),
    message: 'For detailed statistics, admin access is required'
  };

  if (isApiRequest) {
    res.json(publicData);
  } else {
    res.sendFile(path.join(__dirname, 'static', 'public-stats.html'));
  }
});

// Player Performance page - ADMIN ONLY
app.get('/players', requireAdmin, (req, res) => {
  res.sendFile(path.join(__dirname, 'static', 'players.html'));
});

// Public Player Stats page - No authentication required
app.get('/my-stats', (req, res) => {
  res.sendFile(path.join(__dirname, 'static', 'player-stats.html'));
});

// Health check route - ADMIN ONLY for detailed view
app.get('/health', requireAdmin, (req, res) => {
  // Check if request comes from a browser (has Accept header with text/html)
  const acceptHeader = req.get('Accept') || '';
  const isApiRequest = req.query.api === 'true' || 
                      acceptHeader.includes('application/json') ||
                      req.get('User-Agent')?.includes('curl') ||
                      req.get('User-Agent')?.includes('Postman');
  
  if (isApiRequest) {
    // Return JSON for API calls
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
  } else {
    // Serve styled HTML for browser requests
    res.sendFile(path.join(__dirname, 'static', 'health.html'));
  }
});

// Player Performance API endpoint - ADMIN ONLY
app.get('/api/players', requireAdmin, (req, res) => {
  const rankings = getPlayerRankings();
  
  const playerId = req.query.playerId;
  if (playerId) {
    // Return specific player stats
    const playerData = rankings.find(p => p.playerId === playerId);
    if (playerData) {
      res.json({
        player: playerData,
        totalPlayers: rankings.length,
        betterThanPercent: rankings.length > 1 ? 
          ((rankings.length - playerData.rank) / (rankings.length - 1)) * 100 : 100
      });
    } else {
      res.status(404).json({ error: 'Player not found' });
    }
  } else {
    // Return all player rankings
    res.json({
      rankings: rankings,
      totalPlayers: rankings.length,
      summary: {
        totalGamesPlayed: rankings.reduce((sum, p) => sum + p.gamesPlayed, 0),
        averageWinRate: rankings.length > 0 ? 
          rankings.reduce((sum, p) => sum + p.winRate, 0) / rankings.length : 0,
        mostActivePlayer: rankings.reduce((max, p) => 
          p.gamesPlayed > (max?.gamesPlayed || 0) ? p : max, null),
        topPlayer: rankings[0] || null,
        newestPlayer: rankings.reduce((newest, p) => 
          p.firstJoined > (newest?.firstJoined || new Date(0)) ? p : newest, null)
      }
    });
  }
});

// Player Rankings Leaderboard - ADMIN ONLY  
app.get('/api/leaderboard', requireAdmin, (req, res) => {
  const rankings = getPlayerRankings();
  const limit = parseInt(req.query.limit) || 10;
  const sortBy = req.query.sortBy || 'rank'; // rank, winRate, gamesPlayed, rankPoints
  
  let sortedRankings = [...rankings];
  
  switch (sortBy) {
    case 'winRate':
      sortedRankings.sort((a, b) => b.winRate - a.winRate);
      break;
    case 'gamesPlayed':
      sortedRankings.sort((a, b) => b.gamesPlayed - a.gamesPlayed);
      break;
    case 'rankPoints':
      sortedRankings.sort((a, b) => b.rankPoints - a.rankPoints);
      break;
    default:
      // Already sorted by rank
      break;
  }
  
  res.json({
    leaderboard: sortedRankings.slice(0, limit),
    criteria: sortBy,
    totalPlayers: rankings.length,
    lastUpdated: new Date().toISOString()
  });
});

// Statistics API endpoint - ADMIN ONLY
app.get('/api/stats', requireAdmin, (req, res) => {
  const now = new Date();
  const uptime = Math.floor((now - gameStats.serverStartTime) / 1000);
  
  // Since this endpoint requires admin auth, provide full data
  const userStats = {
    total: connectedUsers.size,
    waiting: waitingPlayers.length,
    playing: 0,
    spectating: 0,
    users: []
  };

  // Calculate user statuses and collect user list
  connectedUsers.forEach((user, socketId) => {
    const isPlaying = Array.from(activeGames.values()).some(game => 
      game.player1 === socketId || game.player2 === socketId
    );
    
    if (isPlaying) {
      userStats.playing++;
    } else if (user.roomId && !waitingPlayers.includes(socketId)) {
      userStats.spectating++;
    }

    // Add detailed user info
    userStats.users.push({
      id: socketId.substring(0, 8),
      name: user.name,
      status: isPlaying ? 'playing' : waitingPlayers.includes(socketId) ? 'waiting' : 
              user.roomId ? 'spectating' : 'idle',
      sessionDuration: Math.floor((now - user.connectTime) / 1000),
      lastActivity: Math.floor((now - user.lastActivity) / 1000)
    });
  });

  const playerRankings = getPlayerRankings().slice(0, 10); // Top 10 players
  const totalPlayers = playerStats.size;
  
  const statsData = {
    ...gameStats,
    activeGames: activeGames.size,
    connectedUsers: connectedUsers.size,
    waitingPlayers: waitingPlayers.length,
    serverUptime: uptime,
    memoryUsage: process.memoryUsage(),
    timestamp: now.toISOString(),
    users: userStats,
    playerPerformance: {
      totalPlayers: totalPlayers,
      topPlayers: playerRankings,
      averageGamesPerPlayer: totalPlayers > 0 ? 
        Array.from(playerStats.values()).reduce((sum, p) => sum + p.gamesPlayed, 0) / totalPlayers : 0,
      highestRankPoints: playerRankings[0]?.rankPoints || 0,
      bestWinRate: totalPlayers > 0 ? 
        Math.max(...Array.from(playerStats.values()).map(p => p.winRate)) : 0
    },
    isAdmin: true
  };

  // Check if request comes from a browser or is an API request
  const acceptHeader = req.get('Accept') || '';
  const isApiRequest = req.query.api === 'true' || 
                      acceptHeader.includes('application/json') ||
                      req.get('User-Agent')?.includes('curl') ||
                      req.get('User-Agent')?.includes('Postman');
  
  if (isApiRequest) {
    res.json(statsData);
  } else {
    res.sendFile(path.join(__dirname, 'static', 'stats.html'));
  }
});

// Active games API endpoint - ADMIN ONLY
app.get('/api/games', requireAdmin, (req, res) => {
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

  // Check if request comes from a browser or is an API request
  const acceptHeader = req.get('Accept') || '';
  const isApiRequest = req.query.api === 'true' || 
                      acceptHeader.includes('application/json') ||
                      req.get('User-Agent')?.includes('curl') ||
                      req.get('User-Agent')?.includes('Postman');
  
  if (isApiRequest) {
    res.json(games);
  } else {
    res.sendFile(path.join(__dirname, 'static', 'games.html'));
  }
});

// Performance monitoring endpoint - ADMIN ONLY
app.get('/api/performance', requireAdmin, (req, res) => {
  const memUsage = process.memoryUsage();
  const cpuUsage = process.cpuUsage();
  
  const performanceData = {
    memory: {
      rss: memUsage.rss,
      heapTotal: memUsage.heapTotal,
      heapUsed: memUsage.heapUsed,
      external: memUsage.external
    },
    cpu: {
      user: cpuUsage.user,
      system: cpuUsage.system
    },
    uptime: Math.floor(process.uptime()),
    connections: connectedUsers.size,
    timestamp: new Date().toISOString()
  };

  // Check if request comes from a browser or is an API request
  const acceptHeader = req.get('Accept') || '';
  const isApiRequest = req.query.api === 'true' || 
                      acceptHeader.includes('application/json') ||
                      req.get('User-Agent')?.includes('curl') ||
                      req.get('User-Agent')?.includes('Postman');
  
  if (isApiRequest) {
    res.json(performanceData);
  } else {
    res.sendFile(path.join(__dirname, 'static', 'performance.html'));
  }
});

// Note: Dashboard routes removed - main API routes now serve styled HTML by default

// Game state management
const waitingPlayers = [];
const activeGames = new Map(); // roomId -> game data
const connectedUsers = new Map(); // socket.id -> user data
const aiBots = new Map(); // roomId -> bot data
const gameStats = {
  totalGames: 0,
  activeGames: 0,
  totalMoves: 0,
  completedGames: 0,
  serverStartTime: new Date(),
  averageGameDuration: 0,
  peakConcurrentUsers: 0
};

// Player performance tracking
const playerStats = new Map(); // playerId -> stats object

// Player statistics helper functions
function initializePlayerStats(playerId, playerName) {
  if (!playerStats.has(playerId)) {
    playerStats.set(playerId, {
      playerId: playerId,
      playerName: playerName,
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      totalMoves: 0,
      averageMovesPerGame: 0,
      winRate: 0,
      firstJoined: new Date(),
      lastPlayed: new Date(),
      longestWinStreak: 0,
      currentWinStreak: 0,
      fastestWin: null, // in seconds
      longestGame: null, // in seconds
      preferredSymbol: null, // X or O
      opponentsDefeated: new Set(),
      rankPoints: 1000, // ELO-style ranking system
      gamesAgainstAI: 0,
      winsAgainstAI: 0
    });
  }
  return playerStats.get(playerId);
}

function updatePlayerStats(playerId, playerName, gameResult, gameDuration, moves, opponentId, isAIGame = false) {
  const stats = initializePlayerStats(playerId, playerName);
  
  // Update basic stats
  stats.gamesPlayed++;
  stats.lastPlayed = new Date();
  stats.totalMoves += moves;
  stats.averageMovesPerGame = stats.totalMoves / stats.gamesPlayed;
  
  if (isAIGame) {
    stats.gamesAgainstAI++;
  }
  
  // Update game result stats
  if (gameResult.winner === 'draw') {
    stats.draws++;
    stats.currentWinStreak = 0;
  } else if (gameResult.winner === playerId) {
    stats.wins++;
    stats.currentWinStreak++;
    if (stats.currentWinStreak > stats.longestWinStreak) {
      stats.longestWinStreak = stats.currentWinStreak;
    }
    
    // Update fastest win
    if (!stats.fastestWin || gameDuration < stats.fastestWin) {
      stats.fastestWin = gameDuration;
    }
    
    // Track opponents defeated
    if (opponentId && !isAIGame) {
      stats.opponentsDefeated.add(opponentId);
    }
    
    // Update ranking points (simple ELO-style)
    stats.rankPoints += isAIGame ? 10 : 25;
    
    if (isAIGame) {
      stats.winsAgainstAI++;
    }
  } else {
    stats.losses++;
    stats.currentWinStreak = 0;
    // Lose fewer points for losing
    stats.rankPoints = Math.max(100, stats.rankPoints - (isAIGame ? 5 : 15));
  }
  
  // Update longest game
  if (!stats.longestGame || gameDuration > stats.longestGame) {
    stats.longestGame = gameDuration;
  }
  
  // Calculate win rate
  stats.winRate = (stats.wins / stats.gamesPlayed) * 100;
  
  return stats;
}

function getPlayerRankings() {
  const rankings = Array.from(playerStats.values())
    .filter(stats => stats.gamesPlayed >= 1) // Only include players who have played at least 1 game
    .sort((a, b) => {
      // Primary sort: rank points (descending)
      if (b.rankPoints !== a.rankPoints) {
        return b.rankPoints - a.rankPoints;
      }
      // Secondary sort: win rate (descending)
      if (b.winRate !== a.winRate) {
        return b.winRate - a.winRate;
      }
      // Tertiary sort: games played (descending)
      return b.gamesPlayed - a.gamesPlayed;
    });
  
  return rankings.map((stats, index) => ({
    rank: index + 1,
    ...stats,
    opponentsDefeatedCount: stats.opponentsDefeated.size,
    opponentsDefeated: undefined // Remove the Set for JSON serialization
  }));
}

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log('A user connected:', socket.id);
  
  // Initialize user with temporary data (will be updated when client sends identity)
  connectedUsers.set(socket.id, {
    id: socket.id,
    name: `Player${socket.id.substring(0, 4)}`,
    persistentId: null, // Will be set by client
    status: 'connected',
    roomId: null,
    lastActivity: new Date(),
    connectTime: new Date()
  });

  // Update peak concurrent users
  if (connectedUsers.size > gameStats.peakConcurrentUsers) {
    gameStats.peakConcurrentUsers = connectedUsers.size;
  }

  // Send initial connection confirmation
  socket.emit('connected', {
    socketId: socket.id,
    message: 'Connected successfully'
  });

  // Handle persistent player identity
  socket.on('setPlayerIdentity', (data) => {
    const user = connectedUsers.get(socket.id);
    if (user && data.playerId && data.playerName) {
      const cleanName = data.playerName.trim().substring(0, 20);
      const cleanId = data.playerId.trim().substring(0, 20);
      
      user.name = cleanName;
      user.persistentId = cleanId;
      user.lastActivity = new Date();
      
      console.log(`Player connected with persistent ID: ${cleanId}, Name: ${cleanName}`);
      
      socket.emit('identityConfirmed', { 
        success: true, 
        playerId: cleanId,
        playerName: cleanName,
        message: 'Identity set successfully' 
      });
    }
  });

  // Handle player name updates
  socket.on('setPlayerName', (data) => {
    const user = connectedUsers.get(socket.id);
    if (user && data.name && data.name.trim()) {
      const cleanName = data.name.trim().substring(0, 20); // Limit to 20 characters
      user.name = cleanName;
      user.lastActivity = new Date();
      
      socket.emit('nameUpdated', { 
        success: true, 
        name: cleanName,
        message: 'Name updated successfully' 
      });
      console.log(`Player ${user.persistentId || socket.id} changed name to: ${cleanName}`);
    } else {
      socket.emit('nameUpdated', { 
        success: false, 
        message: 'Invalid name provided' 
      });
    }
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
    } else {
      // If no other players, offer AI after a delay
      setTimeout(() => {
        // Check if player is still waiting
        if (waitingPlayers.includes(socket.id)) {
          socket.emit('aiOfferAvailable', { 
            message: 'No other players found. Would you like to play against AI?',
            difficulties: ['easy', 'medium', 'hard']
          });
        }
      }, 5000); // 5 second delay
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

  // Handle AI game requests
  socket.on('playWithAI', (data) => {
    const difficulty = data?.difficulty || 'medium';
    createAIGame(socket.id, difficulty);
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

function createAIGame(playerId, difficulty = 'medium') {
  const user = connectedUsers.get(playerId);
  if (!user) {
    const socket = io.sockets.sockets.get(playerId);
    if (socket) socket.emit('error', { message: 'User not found' });
    return;
  }

  // Check if already in a game
  if (user.roomId) {
    const socket = io.sockets.sockets.get(playerId);
    if (socket) socket.emit('error', { message: 'Already in a game' });
    return;
  }

  const roomId = generateRoomId();
  const bot = createAIBot(roomId, difficulty);
  
  const gameData = {
    roomId,
    player1: playerId,
    player2: bot.id,
    board: Array(9).fill(null),
    currentTurn: playerId, // Human starts
    status: 'playing',
    createdAt: new Date(),
    isAIGame: true,
    aiDifficulty: difficulty
  };
  
  activeGames.set(roomId, gameData);
  
  // Update statistics
  gameStats.totalGames++;
  gameStats.activeGames++;
  
  // Update user data
  connectedUsers.get(playerId).roomId = roomId;
  
  // Join socket room
  const playerSocket = io.sockets.sockets.get(playerId);
  if (playerSocket) playerSocket.join(roomId);
  
  // Send game start to player
  sendGameUpdate(roomId);
  
  // If it's AI's turn from the start, trigger AI move
  if (gameData.currentTurn === bot.id) {
    makeAIMove(roomId);
  }
  
  console.log(`AI Game created: ${roomId} with player ${playerId} vs ${bot.name} (${difficulty})`);
}

// Handle player moves
function handleMove(socketId, moveData) {
  const user = connectedUsers.get(socketId);
  const socket = io.sockets.sockets.get(socketId);
  const isAIBot = aiBots.has(moveData.roomId) && aiBots.get(moveData.roomId).id === socketId;
  
  // For human players, we need user and socket. For AI bots, we skip this check
  if (!isAIBot && (!user || !socket)) {
    console.log(`Move rejected: user=${!!user}, socket=${!!socket}, isAI=${isAIBot}`);
    return;
  }

  if (!moveData || !moveData.roomId) {
    if (socket) socket.emit('moveError', 'Invalid move data');
    return;
  }

  const game = activeGames.get(moveData.roomId);
  if (!game) {
    if (socket) socket.emit('moveError', 'Game not found');
    return;
  }

  if (game.status !== 'playing') {
    if (socket) socket.emit('moveError', 'Game is not active');
    return;
  }
  
  // Validate it's the player's turn
  if (game.currentTurn !== socketId) {
    if (socket) socket.emit('moveError', 'Not your turn');
    console.log(`Turn validation failed: expected=${game.currentTurn}, actual=${socketId}`);
    return;
  }

  // Check if player belongs to this game
  if (game.player1 !== socketId && game.player2 !== socketId) {
    if (socket) socket.emit('moveError', 'You are not a player in this game');
    return;
  }
  
  // Validate move
  const { index } = moveData;
  if (typeof index !== 'number' || index < 0 || index > 8) {
    if (socket) socket.emit('moveError', 'Invalid move position');
    return;
  }

  if (game.board[index] !== null) {
    if (socket) socket.emit('moveError', 'Position already taken');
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
    
    // Update player performance statistics using persistent IDs
    const player1Data = connectedUsers.get(game.player1);
    const player2Data = connectedUsers.get(game.player2);
    
    if (player1Data && !game.isAIGame) {
      const movesCount = game.board.flat().filter(cell => cell === 'X').length;
      const player1Id = player1Data.persistentId || game.player1;
      const player2Id = player2Data?.persistentId || game.player2;
      updatePlayerStats(player1Id, player1Data.name, gameResult, gameDuration, movesCount, player2Id, false);
    }
    
    if (player2Data && !game.isAIGame) {
      const movesCount = game.board.flat().filter(cell => cell === 'O').length;
      const player1Id = player1Data?.persistentId || game.player1;
      const player2Id = player2Data.persistentId || game.player2;
      updatePlayerStats(player2Id, player2Data.name, gameResult, gameDuration, movesCount, player1Id, false);
    } else if (game.isAIGame && player1Data) {
      // Handle AI game statistics for human player
      const humanMoves = game.currentPlayerSymbol === 'X' ? 
        game.board.flat().filter(cell => cell === 'X').length :
        game.board.flat().filter(cell => cell === 'O').length;
      const player1Id = player1Data.persistentId || game.player1;
      updatePlayerStats(player1Id, player1Data.name, gameResult, gameDuration, humanMoves, 'AI', true);
    }
  } else {
    // Switch turns
    game.currentTurn = game.currentTurn === game.player1 ? game.player2 : game.player1;
  }
  
  // Send update to all players in room
  sendGameUpdate(moveData.roomId);
  
  // If it's an AI game and it's the bot's turn, make AI move
  if (game.isAIGame && !gameResult && aiBots.has(moveData.roomId)) {
    makeAIMove(moveData.roomId);
  }
}

// Send game state update to all players and spectators in room
function sendGameUpdate(roomId) {
  const game = activeGames.get(roomId);
  if (!game) return;
  
  const player1Name = connectedUsers.get(game.player1)?.name || 'Player 1';
  let player2Name = 'Waiting...';
  
  // Handle AI game names
  if (game.isAIGame && aiBots.has(roomId)) {
    const bot = aiBots.get(roomId);
    player2Name = `${bot.name} (${bot.difficulty.toUpperCase()})`;
  } else if (game.player2) {
    player2Name = connectedUsers.get(game.player2)?.name || 'Player 2';
  }
  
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
      roomCode: game.roomCode,
      isAIGame: game.isAIGame || false
    });
  }
  
  // Send to player 2 (only if it's not an AI bot)
  if (game.player2 && !game.isAIGame) {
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
        roomCode: game.roomCode,
        isAIGame: false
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

  // For AI games, immediately restart since only human player needs to vote
  if (game.isAIGame) {
    const socket = io.sockets.sockets.get(socketId);
    if (socket) {
      socket.emit('playAgainVoted', 'Starting new AI game...');
    }
    
    // Restart AI game immediately
    restartAIGame(roomId);
    return;
  }

  // For human vs human games, use voting system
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

// Restart AI game in same room
function restartAIGame(roomId) {
  const game = activeGames.get(roomId);
  const bot = aiBots.get(roomId);
  
  if (!game || !bot) return;

  // Reset game state but keep player, bot, and room
  game.board = Array(9).fill(null);
  game.currentTurn = game.player1; // Human always starts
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

  // Notify the human player
  const playerSocket = io.sockets.sockets.get(game.player1);
  if (playerSocket) {
    playerSocket.emit('gameRestarted', {
      message: `New game vs ${bot.name} started!`,
      roomId: roomId,
      isMyTurn: true,
      mySymbol: 'X'
    });
  }

  // Send fresh game state
  sendGameUpdate(roomId);
  sendSpectatorUpdatesInRoom(roomId);

  console.log(`AI Game restarted in room ${roomId} - ${game.player1} vs ${bot.name} (${bot.difficulty})`);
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

// AI Bot Logic
function createAIBot(roomId, difficulty = 'medium') {
  const botName = AI_BOT_NAMES[Math.floor(Math.random() * AI_BOT_NAMES.length)];
  const botId = `bot_${roomId}_${Date.now()}`;
  
  const bot = {
    id: botId,
    name: botName,
    difficulty: difficulty,
    roomId: roomId,
    isBot: true
  };
  
  aiBots.set(roomId, bot);
  return bot;
}

function getAIMove(board, difficulty = 'medium') {
  const emptyCells = [];
  for (let i = 0; i < 9; i++) {
    if (board[i] === null) {
      emptyCells.push(i);
    }
  }
  
  if (emptyCells.length === 0) return -1;
  
  switch (difficulty) {
    case 'easy':
      return getRandomMove(emptyCells);
    case 'medium':
      return getMediumMove(board, emptyCells);
    case 'hard':
      return getBestMove(board, emptyCells);
    default:
      return getMediumMove(board, emptyCells);
  }
}

function getRandomMove(emptyCells) {
  return emptyCells[Math.floor(Math.random() * emptyCells.length)];
}

function getMediumMove(board, emptyCells) {
  // 70% chance for smart move, 30% random
  if (Math.random() < 0.7) {
    const smartMove = getBestMove(board, emptyCells);
    return smartMove !== -1 ? smartMove : getRandomMove(emptyCells);
  }
  return getRandomMove(emptyCells);
}

function getBestMove(board, emptyCells) {
  // Check if AI can win
  for (let cell of emptyCells) {
    const testBoard = [...board];
    testBoard[cell] = 'O';
    if (checkWinner(testBoard)?.winner === 'O') {
      return cell;
    }
  }
  
  // Check if need to block player from winning
  for (let cell of emptyCells) {
    const testBoard = [...board];
    testBoard[cell] = 'X';
    if (checkWinner(testBoard)?.winner === 'X') {
      return cell;
    }
  }
  
  // Prefer center, then corners, then edges
  const priorities = [4, 0, 2, 6, 8, 1, 3, 5, 7];
  for (let cell of priorities) {
    if (emptyCells.includes(cell)) {
      return cell;
    }
  }
  
  return getRandomMove(emptyCells);
}

function makeAIMove(roomId) {
  const game = activeGames.get(roomId);
  const bot = aiBots.get(roomId);
  
  if (!game || !bot || game.status !== 'playing') {
    return;
  }
  
  // Check if it's bot's turn
  if (game.currentTurn !== bot.id) {
    return;
  }
  
  setTimeout(() => {
    // Double-check game state before making move
    const currentGame = activeGames.get(roomId);
    if (!currentGame || currentGame.status !== 'playing' || currentGame.currentTurn !== bot.id) {
      return;
    }
    
    const aiMove = getAIMove(currentGame.board, bot.difficulty);
    
    if (aiMove !== -1) {
      handleMove(bot.id, { roomId: roomId, index: aiMove });
    }
  }, AI_BOT_DELAY);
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