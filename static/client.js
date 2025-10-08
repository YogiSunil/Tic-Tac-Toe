// Client-side Socket.IO connection and game logic
class TicTacToeClient {
    constructor() {
        this.socket = io();
        this.gameState = {
            board: Array(9).fill(null),
            isMyTurn: false,
            mySymbol: null,
            gameStatus: 'waiting',
            roomId: null
        };
        this.previousBoard = Array(9).fill(null);
        
        // Initialize persistent player identity
        this.initializePlayerIdentity();
        
        this.initializeElements();
        this.setupSocketListeners();
        this.setupEventListeners();
        
        // Update UI with persistent identity
        this.updatePlayerInfo();
    }
    
    initializePlayerIdentity() {
        // Get or create persistent player ID and name
        let playerId = localStorage.getItem('tictactoe_player_id');
        let playerName = localStorage.getItem('tictactoe_player_name');
        
        if (!playerId) {
            // Generate a unique player ID
            playerId = 'Player' + Math.random().toString(36).substr(2, 8);
            localStorage.setItem('tictactoe_player_id', playerId);
        }
        
        if (!playerName) {
            // Set default name same as ID, user can change it later
            playerName = playerId;
            localStorage.setItem('tictactoe_player_name', playerName);
        }
        
        this.playerId = playerId;
        this.playerName = playerName;
    }
    
    updatePlayerInfo() {
        if (this.playerInfo) {
            this.playerInfo.textContent = `${this.playerName} (${this.playerId})`;
        }
        if (this.connectionStatus) {
            this.connectionStatus.textContent = 'Connected';
            this.connectionStatus.style.color = '#4CAF50';
        }
    }
    
    changePlayerName() {
        const newName = prompt('Enter your new player name:', this.playerName);
        if (newName && newName.trim() && newName.trim() !== this.playerName) {
            const cleanName = newName.trim().substring(0, 20);
            this.playerName = cleanName;
            localStorage.setItem('tictactoe_player_name', cleanName);
            
            // Send updated name to server
            this.socket.emit('setPlayerName', { name: cleanName });
            this.updatePlayerInfo();
        }
    }

    initializeElements() {
        // Get DOM elements
        this.connectionStatus = document.getElementById('connection-status');
        this.playerInfo = document.getElementById('player-info');
        this.gameBoard = document.getElementById('game-board');
        this.playNowBtn = document.getElementById('play-now-btn');
        this.playAIBtn = document.getElementById('play-ai-btn');
        this.spectateBtn = document.getElementById('spectate-btn');
        this.cells = document.querySelectorAll('.cell');
        
        // AI elements
        this.aiDifficultySection = document.getElementById('ai-difficulty-section');
        this.aiDifficultyBtns = document.querySelectorAll('.ai-difficulty');
        this.cancelAIBtn = document.getElementById('cancel-ai-btn');
        
        // Private room elements
        this.createRoomBtn = document.getElementById('create-room-btn');
        this.joinRoomBtn = document.getElementById('join-room-btn');
        this.roomCodeInput = document.getElementById('room-code-input');
        this.roomCodeDisplay = document.getElementById('room-code-display');
        this.currentRoomCode = document.getElementById('current-room-code');
        
        // Game result elements
        this.playAgainBtn = document.getElementById('play-again-btn');
        this.leaveRoomBtn = document.getElementById('leave-room-btn');
        this.quitRoomBtn = document.getElementById('quit-room-btn');
        this.gameResultSection = document.getElementById('game-result-section');
        this.gameResultText = document.getElementById('game-result-text');
        this.playAgainStatus = document.getElementById('play-again-status');
        this.voteCount = document.getElementById('vote-count');
        
        // Chat elements
        this.chatSection = document.getElementById('chat-section');
        this.chatMessages = document.getElementById('chat-messages');
        this.chatInput = document.getElementById('chat-input');
        this.sendChatBtn = document.getElementById('send-chat');
    }

    setupSocketListeners() {
        // Connection events
        this.socket.on('connect', () => {
            console.log('Connected to server');
            this.updateConnectionStatus('connected', 'Connected');
        });

        this.socket.on('disconnect', () => {
            console.log('Disconnected from server');
            this.updateConnectionStatus('disconnected', 'Disconnected');
            this.showNotification('Connection lost! Trying to reconnect...', 'error');
        });

        this.socket.on('reconnect', () => {
            console.log('Reconnected to server');
            this.updateConnectionStatus('connected', 'Reconnected');
            this.showNotification('Reconnected successfully!', 'success');
            
            // Try to rejoin game if we were in one
            if (this.gameState.roomId && this.gameState.gameStatus === 'playing') {
                this.socket.emit('reconnectToGame', { roomId: this.gameState.roomId });
            }
        });

        // Game events
        this.socket.on('gameUpdate', (data) => {
            this.handleGameUpdate(data);
        });

        // Chat events
        this.socket.on('chatMessage', (data) => {
            this.addChatMessage(data.sender, data.message, data.isOwn);
        });

        // Spectator events
        this.socket.on('spectateUpdate', (data) => {
            this.handleSpectateUpdate(data);
        });

        this.socket.on('spectateError', (message) => {
            this.showNotification(message, 'error');
        });

        // Private room events
        this.socket.on('privateRoomCreated', (data) => {
            this.handlePrivateRoomCreated(data);
        });

        this.socket.on('joinPrivateRoomError', (message) => {
            this.showNotification('Join room error: ' + message, 'error');
            this.joinRoomBtn.disabled = false;
            this.joinRoomBtn.textContent = 'Join Room';
        });

        // Play again events
        this.socket.on('playAgainVoted', (message) => {
            this.showNotification('Vote recorded! Waiting for opponent...', 'info');
        });

        this.socket.on('playAgainStatus', (data) => {
            this.updatePlayAgainStatus(data);
        });

        this.socket.on('gameRestarted', (data) => {
            this.handleGameRestart(data);
        });

        this.socket.on('playAgainError', (message) => {
            this.showNotification('Play again error: ' + message, 'error');
        });

        this.socket.on('leftRoom', (message) => {
            this.showNotification(message, 'info');
            this.resetGame();
        });

        this.socket.on('roomClosed', (message) => {
            this.showNotification('Room closed: ' + message, 'info');
            this.resetGame();
        });

        // AI-related events
        this.socket.on('aiOfferAvailable', (data) => {
            this.showNotification(data.message, 'info');
            this.showAIOfferDialog();
        });

        // Error handling
        this.socket.on('moveError', (message) => {
            this.showNotification('Move error: ' + message, 'error');
        });

        this.socket.on('queueJoined', (data) => {
            this.showNotification('Searching for opponent...', 'info');
        });

        // Connection events
        this.socket.on('connect', () => {
            // Send our persistent identity to the server
            this.socket.emit('setPlayerIdentity', {
                playerId: this.playerId,
                playerName: this.playerName
            });
        });
        
        this.socket.on('connected', (data) => {
            console.log('Connected with player ID:', data.playerId);
            // Keep our persistent identity, don't override with server-generated ones
            this.updatePlayerInfo();
        });

        this.socket.on('reconnectSuccess', (message) => {
            this.showNotification('Reconnected to game!', 'success');
        });

        this.socket.on('reconnectError', (message) => {
            this.showNotification('Reconnection failed: ' + message, 'error');
        });

        // Keep-alive ping
        setInterval(() => {
            if (this.socket.connected) {
                this.socket.emit('ping');
            }
        }, 30000); // Every 30 seconds

        this.socket.on('error', (error) => {
            console.error('Socket error:', error);
            this.showNotification('Error: ' + error.message, 'error');
        });
    }

    setupEventListeners() {
        // Play Now button
        this.playNowBtn.addEventListener('click', () => {
            this.joinMatchmaking();
        });

        // Play AI button
        this.playAIBtn.addEventListener('click', () => {
            this.showAIDifficultySelection();
        });

        // Spectate button
        this.spectateBtn.addEventListener('click', () => {
            this.spectateRandom();
        });

        // Game board clicks
        this.cells.forEach((cell, index) => {
            cell.addEventListener('click', () => {
                this.makeMove(index);
            });
        });

        // Chat functionality
        this.sendChatBtn.addEventListener('click', () => {
            this.sendChatMessage();
        });

        this.chatInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.sendChatMessage();
            }
        });

        // Private room controls
        this.createRoomBtn.addEventListener('click', () => {
            this.createPrivateRoom();
        });

        this.joinRoomBtn.addEventListener('click', () => {
            this.joinPrivateRoom();
        });

        this.roomCodeInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.joinPrivateRoom();
            }
        });

        // Auto-uppercase room code input
        this.roomCodeInput.addEventListener('input', (e) => {
            e.target.value = e.target.value.toUpperCase();
        });

        // Play again and leave room buttons
        this.playAgainBtn.addEventListener('click', () => {
            this.votePlayAgain();
        });

        this.leaveRoomBtn.addEventListener('click', () => {
            this.leaveRoom();
        });

        this.quitRoomBtn.addEventListener('click', () => {
            this.quitRoom();
        });

        // AI difficulty selection buttons
        this.aiDifficultyBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const difficulty = btn.dataset.difficulty;
                this.playWithAI(difficulty);
            });
        });

        // Cancel AI selection
        this.cancelAIBtn.addEventListener('click', () => {
            this.hideAIDifficultySelection();
        });
    }

    updateConnectionStatus(status, text) {
        this.connectionStatus.textContent = text;
        this.connectionStatus.className = status;
    }

    updatePlayerInfo(info) {
        this.playerInfo.textContent = info;
    }

    joinMatchmaking() {
        console.log('Joining matchmaking...');
        this.socket.emit('joinQueue');
        this.playNowBtn.disabled = true;
        this.playNowBtn.textContent = 'Searching...';
        this.updatePlayerInfo('Looking for opponent...');
    }

    spectateRandom() {
        console.log('Spectating random game...');
        this.socket.emit('spectateRandom');
        this.spectateBtn.disabled = true;
        this.spectateBtn.textContent = 'Finding game...';
    }

    handleSpectateUpdate(data) {
        console.log('Spectating game:', data);
        
        this.gameState.board = data.board;
        this.gameState.gameStatus = 'spectating';
        this.gameState.roomId = data.roomId;
        this.gameState.isSpectator = true;
        this.gameState.winner = data.winner;
        this.gameState.winningLine = data.winningLine;
        
        this.renderBoard();
        
        let spectatorInfo = `👀 Spectating: ${data.player1} vs ${data.player2}`;
        if (data.winner) {
            if (data.winner === 'DRAW') {
                spectatorInfo += ' - Game ended in a draw!';
            } else {
                spectatorInfo += ` - ${data.winner} wins!`;
            }
        } else {
            spectatorInfo += ` (${data.currentTurn}'s turn)`;
        }
        
        if (data.isPrivate) {
            spectatorInfo += ` 🔐 Private Room: ${data.roomCode}`;
        }
        
        this.updatePlayerInfo(spectatorInfo);
        this.playNowBtn.disabled = false;
        this.playNowBtn.textContent = 'Stop Spectating';
        this.spectateBtn.disabled = true;
        this.spectateBtn.textContent = 'Spectating...';
    }

    makeMove(index) {
        if (!this.gameState.isMyTurn || this.gameState.board[index] !== null) {
            return;
        }

        console.log('Making move at index:', index);
        this.socket.emit('makeMove', {
            roomId: this.gameState.roomId,
            index: index
        });
    }

    handleGameUpdate(data) {
        console.log('Game update:', data);
        
        // Update local game state
        this.gameState.board = data.board || this.gameState.board;
        this.gameState.isMyTurn = data.isMyTurn || false;
        this.gameState.mySymbol = data.mySymbol || this.gameState.mySymbol;
        this.gameState.gameStatus = data.gameStatus || this.gameState.gameStatus;
        this.gameState.roomId = data.roomId || this.gameState.roomId;
        this.gameState.winner = data.winner;
        this.gameState.winningLine = data.winningLine;
        this.gameState.opponent = data.opponent;
        this.gameState.isPrivate = data.isPrivate;
        this.gameState.roomCode = data.roomCode;
        this.gameState.isAIGame = data.isAIGame || false;

        // Update UI
        this.renderBoard();
        this.updateGameUI();
        
        // Show room code if private
        if (data.isPrivate && data.roomCode) {
            this.showRoomCode(data.roomCode);
        }
    }

    renderBoard() {
        this.cells.forEach((cell, index) => {
            const value = this.gameState.board[index];
            const prevValue = this.previousBoard ? this.previousBoard[index] : null;
            
            cell.textContent = value || '';
            cell.className = 'cell';
            
            if (value) {
                cell.classList.add(value.toLowerCase());
                cell.classList.add('disabled');
                
                // Add animation for new moves
                if (prevValue !== value) {
                    cell.classList.add('recent-move');
                    setTimeout(() => cell.classList.remove('recent-move'), 500);
                    this.playMoveSound();
                }
            } else if (!this.gameState.isMyTurn || this.gameState.gameStatus !== 'playing') {
                cell.classList.add('disabled');
            }
        });
        
        // Highlight winning line if game is finished
        if (this.gameState.winningLine && this.gameState.gameStatus === 'finished') {
            this.highlightWinningLine(this.gameState.winningLine);
        }
        
        // Store board for next comparison
        this.previousBoard = [...this.gameState.board];
    }

    playMoveSound() {
        // Create audio feedback for moves
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        oscillator.frequency.setValueAtTime(800, audioContext.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(400, audioContext.currentTime + 0.1);
        
        gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.1);
        
        oscillator.start(audioContext.currentTime);
        oscillator.stop(audioContext.currentTime + 0.1);
    }

    highlightWinningLine(winningLine) {
        if (winningLine) {
            winningLine.forEach(index => {
                this.cells[index].classList.add('winning');
            });
        }
    }

    updateGameUI() {
        // Update player info based on game state
        if (this.gameState.gameStatus === 'waiting') {
            this.updatePlayerInfo('Waiting for game...');
            this.playNowBtn.disabled = false;
            this.playNowBtn.textContent = 'Play Now';
            this.playAIBtn.disabled = false;
            this.playAIBtn.textContent = 'Play with AI';
            this.spectateBtn.disabled = false;
            this.spectateBtn.textContent = 'Spectate Random';
            this.quitRoomBtn.style.display = 'none';
            this.hideAIDifficultySelection();
        } else if (this.gameState.gameStatus === 'spectating') {
            // Spectating mode - show quit button for spectators
            this.quitRoomBtn.style.display = 'inline-block';
            this.quitRoomBtn.textContent = 'Stop Spectating';
            return;
        } else if (this.gameState.gameStatus === 'playing') {
            const turnInfo = this.gameState.isMyTurn ? 
                `Your turn (${this.gameState.mySymbol})` : 
                (this.gameState.isAIGame ? 'AI is thinking...' : 'Opponent\'s turn');
            this.updatePlayerInfo(turnInfo);
            this.playNowBtn.disabled = true;
            this.playNowBtn.textContent = 'In Game';
            this.playAIBtn.disabled = true;
            this.playAIBtn.textContent = 'In Game';
            this.quitRoomBtn.style.display = 'inline-block';
            this.quitRoomBtn.textContent = 'Quit Game';
            this.hideAIDifficultySelection();
            this.showHideChat(true);
        } else if (this.gameState.gameStatus === 'finished') {
            this.handleGameEnd();
            this.quitRoomBtn.style.display = 'inline-block';
            this.quitRoomBtn.textContent = 'Quit Room';
        } else if (this.gameState.gameStatus === 'abandoned') {
            this.updatePlayerInfo('Game abandoned - Opponent disconnected');
            this.playNowBtn.disabled = false;
            this.playNowBtn.textContent = 'Play Again';
            this.quitRoomBtn.style.display = 'none';
        }
    }

    handleGameEnd() {
        const { winner, mySymbol } = this.gameState;
        let message = '';
        let result = '';
        
        if (winner === 'DRAW') {
            message = 'Game ended in a draw!';
            result = 'draw';
        } else if (winner === mySymbol) {
            message = `🎉 You won! (${winner})`;
            result = 'win';
        } else {
            message = `😔 You lost! (${winner} wins)`;
            result = 'lose';
        }
        
        this.updatePlayerInfo(message);
        this.showNotification(message, winner === mySymbol ? 'success' : 'info');
        
        // Show game result section for play-again functionality
        if (!this.gameState.isSpectator) {
            this.showGameResult(result, winner);
        }
        
        // For spectators, just show a simple notification
        if (this.gameState.isSpectator) {
            if (winner === 'DRAW') {
                this.showNotification('Game ended in a draw!', 'info');
            } else {
                this.showNotification(`Game ended! ${winner} wins!`, 'info');
            }
        }
    }

    showNotification(message, type = 'info') {
        // Simple notification system with visual feedback
        console.log(`${type.toUpperCase()}: ${message}`);
        
        // Create temporary notification element
        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.textContent = message;
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 12px 20px;
            border-radius: 6px;
            color: white;
            font-weight: 500;
            z-index: 1000;
            max-width: 300px;
            word-wrap: break-word;
            background: ${type === 'error' ? '#e74c3c' : type === 'success' ? '#27ae60' : '#3498db'};
            box-shadow: 0 4px 12px rgba(0,0,0,0.2);
            transform: translateX(400px);
            transition: transform 0.3s ease;
        `;
        
        document.body.appendChild(notification);
        
        // Animate in
        setTimeout(() => {
            notification.style.transform = 'translateX(0)';
        }, 100);
        
        // Remove after 3 seconds
        setTimeout(() => {
            notification.style.transform = 'translateX(400px)';
            setTimeout(() => {
                if (notification.parentNode) {
                    notification.parentNode.removeChild(notification);
                }
            }, 300);
        }, 3000);
    }

    sendChatMessage() {
        const message = this.chatInput.value.trim();
        if (!message || !this.gameState.roomId) {
            return;
        }

        this.socket.emit('chatMessage', {
            roomId: this.gameState.roomId,
            message: message
        });

        this.chatInput.value = '';
    }

    addChatMessage(sender, message, isOwn = false) {
        const messageElement = document.createElement('div');
        messageElement.className = `chat-message ${isOwn ? 'own' : ''}`;
        
        messageElement.innerHTML = `
            <span class="sender">${sender}:</span>
            <span class="text">${this.escapeHtml(message)}</span>
        `;

        this.chatMessages.appendChild(messageElement);
        this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    createPrivateRoom() {
        console.log('Creating private room...');
        this.socket.emit('createPrivateRoom');
        this.createRoomBtn.disabled = true;
        this.createRoomBtn.textContent = 'Creating...';
    }

    joinPrivateRoom() {
        const roomCode = this.roomCodeInput.value.trim().toUpperCase();
        if (!roomCode) {
            this.showNotification('Please enter a room code', 'error');
            return;
        }

        console.log('Joining private room:', roomCode);
        this.socket.emit('joinPrivateRoom', { roomCode });
        this.joinRoomBtn.disabled = true;
        this.joinRoomBtn.textContent = 'Joining...';
    }

    handlePrivateRoomCreated(data) {
        console.log('Private room created:', data);
        this.showNotification(data.message, 'success');
        this.showRoomCode(data.roomCode);
        this.createRoomBtn.disabled = false;
        this.createRoomBtn.textContent = 'Create Private Room';
        
        this.updatePlayerInfo('🔐 Private room created! Waiting for opponent...');
        this.playNowBtn.disabled = true;
        this.playNowBtn.textContent = 'Waiting for Player';
    }

    showRoomCode(roomCode) {
        this.currentRoomCode.textContent = roomCode;
        this.roomCodeDisplay.style.display = 'block';
    }

    hideRoomCode() {
        this.roomCodeDisplay.style.display = 'none';
        this.currentRoomCode.textContent = '';
    }

    showHideChat(show) {
        this.chatSection.style.display = show ? 'block' : 'none';
    }

    resetGame() {
        this.gameState = {
            board: Array(9).fill(null),
            isMyTurn: false,
            mySymbol: null,
            gameStatus: 'waiting',
            roomId: null,
            winner: null,
            winningLine: null,
            isSpectator: false,
            isPrivate: false,
            roomCode: null
        };
        this.renderBoard();
        this.updateGameUI();
        this.showHideChat(false);
        this.chatMessages.innerHTML = '';
        this.hideRoomCode();
        
        // Reset button states
        this.createRoomBtn.disabled = false;
        this.createRoomBtn.textContent = 'Create Private Room';
        this.joinRoomBtn.disabled = false;
        this.joinRoomBtn.textContent = 'Join Room';
        this.roomCodeInput.value = '';
        this.hideGameResult();
    }

    // Play again functionality
    votePlayAgain() {
        if (this.gameState.roomId && this.gameState.gameStatus === 'finished') {
            this.socket.emit('playAgain', { roomId: this.gameState.roomId });
            this.playAgainBtn.disabled = true;
            this.playAgainBtn.textContent = 'Voted!';
        }
    }

    leaveRoom() {
        if (this.gameState.roomId) {
            this.socket.emit('leaveRoom', { roomId: this.gameState.roomId });
        }
    }

    quitRoom() {
        if (this.gameState.roomId) {
            // For spectators and players, use the same leave room functionality
            this.socket.emit('leaveRoom', { roomId: this.gameState.roomId });
        } else {
            // If not in a room, just reset the game state
            this.resetGame();
        }
    }

    updatePlayAgainStatus(data) {
        const { votes, required } = data;
        if (votes !== undefined && required !== undefined) {
            this.voteCount.textContent = `${votes}/${required}`;
            this.playAgainStatus.style.display = 'block';
        }
    }

    handleGameRestart(data) {
        // Reset game state but keep room info
        this.gameState.board = Array(9).fill(null);
        this.gameState.isMyTurn = data.isMyTurn;
        this.gameState.mySymbol = data.mySymbol;
        this.gameState.gameStatus = 'playing';
        this.gameState.winner = null;
        this.gameState.winningLine = null;

        // Re-render the board and UI
        this.renderBoard();
        this.updateGameUI();
        this.hideGameResult();
        
        this.showNotification('Game restarted! Good luck!', 'success');
    }

    showGameResult(result, winner) {
        this.gameResultSection.style.display = 'block';
        
        if (result === 'win') {
            this.gameResultText.textContent = '🎉 You Won!';
        } else if (result === 'lose') {
            this.gameResultText.textContent = '😞 You Lost!';
        } else {
            this.gameResultText.textContent = '🤝 It\'s a Draw!';
        }

        // Show buttons for players, hide for spectators
        if (!this.gameState.isSpectator) {
            this.playAgainBtn.style.display = 'inline-block';
            this.leaveRoomBtn.style.display = 'inline-block';
            this.playAgainBtn.disabled = false;
            
            // Different text for AI games
            if (this.gameState.isAIGame) {
                this.playAgainBtn.textContent = 'Play Again vs AI';
            } else {
                this.playAgainBtn.textContent = 'Play Again';
            }
        } else {
            this.playAgainBtn.style.display = 'none';
            this.leaveRoomBtn.style.display = 'none';
        }
    }

    hideGameResult() {
        this.gameResultSection.style.display = 'none';
        this.playAgainStatus.style.display = 'none';
        this.playAgainStatus.textContent = '';
    }

    // AI functionality methods
    showAIDifficultySelection() {
        this.aiDifficultySection.style.display = 'block';
        this.playAIBtn.disabled = true;
        this.playAIBtn.textContent = 'Choose Difficulty...';
    }

    hideAIDifficultySelection() {
        this.aiDifficultySection.style.display = 'none';
        this.playAIBtn.disabled = false;
        this.playAIBtn.textContent = 'Play with AI';
    }

    playWithAI(difficulty) {
        console.log(`Starting AI game with difficulty: ${difficulty}`);
        this.socket.emit('playWithAI', { difficulty: difficulty });
        this.hideAIDifficultySelection();
        this.playAIBtn.disabled = true;
        this.playAIBtn.textContent = `Starting AI (${difficulty.toUpperCase()})...`;
        this.updatePlayerInfo(`Starting game against AI (${difficulty.toUpperCase()})`);
    }

    showAIOfferDialog() {
        // This could be enhanced with a modal, for now just show the AI difficulty selection
        this.showNotification('Click "Play with AI" to choose difficulty and start!', 'info');
        this.showAIDifficultySelection();
    }
}

// Global function to view player stats
function viewMyStats() {
    if (window.game && window.game.playerId) {
        // Use the persistent player ID
        const playerId = window.game.playerId;
        const url = `/my-stats?playerId=${encodeURIComponent(playerId)}&auto=true`;
        window.location.href = url;
    } else {
        alert('Please connect to the game first to view your stats!');
    }
}

// Initialize the game when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    console.log('Initializing Tic-Tac-Toe client...');
    window.game = new TicTacToeClient();
});