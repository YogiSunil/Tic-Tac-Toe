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
        
        this.initializeElements();
        this.setupSocketListeners();
        this.setupEventListeners();
    }

    initializeElements() {
        // Get DOM elements
        this.connectionStatus = document.getElementById('connection-status');
        this.playerInfo = document.getElementById('player-info');
        this.gameBoard = document.getElementById('game-board');
        this.playNowBtn = document.getElementById('play-now-btn');
        this.spectateBtn = document.getElementById('spectate-btn');
        this.cells = document.querySelectorAll('.cell');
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
        });

        // Game events will be added later
        this.socket.on('gameUpdate', (data) => {
            this.handleGameUpdate(data);
        });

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

        // Update UI
        this.renderBoard();
        this.updateGameUI();
    }

    renderBoard() {
        this.cells.forEach((cell, index) => {
            const value = this.gameState.board[index];
            cell.textContent = value || '';
            cell.className = 'cell';
            
            if (value) {
                cell.classList.add(value.toLowerCase());
                cell.classList.add('disabled');
            } else if (!this.gameState.isMyTurn || this.gameState.gameStatus !== 'playing') {
                cell.classList.add('disabled');
            }
        });
    }

    updateGameUI() {
        // Update player info based on game state
        if (this.gameState.gameStatus === 'waiting') {
            this.updatePlayerInfo('Waiting for game...');
            this.playNowBtn.disabled = false;
            this.playNowBtn.textContent = 'Play Now';
        } else if (this.gameState.gameStatus === 'playing') {
            const turnInfo = this.gameState.isMyTurn ? 
                `Your turn (${this.gameState.mySymbol})` : 
                'Opponent\'s turn';
            this.updatePlayerInfo(turnInfo);
            this.playNowBtn.disabled = true;
            this.playNowBtn.textContent = 'In Game';
        } else if (this.gameState.gameStatus === 'finished') {
            this.handleGameEnd();
        } else if (this.gameState.gameStatus === 'abandoned') {
            this.updatePlayerInfo('Game abandoned - Opponent disconnected');
            this.playNowBtn.disabled = false;
            this.playNowBtn.textContent = 'Play Again';
        }
    }

    handleGameEnd() {
        const { winner, mySymbol } = this.gameState;
        let message = '';
        
        if (winner === 'DRAW') {
            message = 'Game ended in a draw!';
        } else if (winner === mySymbol) {
            message = `🎉 You won! (${winner})`;
        } else {
            message = `😔 You lost! (${winner} wins)`;
        }
        
        this.updatePlayerInfo(message);
        this.playNowBtn.disabled = false;
        this.playNowBtn.textContent = 'Play Again';
        this.showNotification(message, winner === mySymbol ? 'success' : 'info');
        
        // Auto-reset after 3 seconds
        setTimeout(() => {
            if (this.gameState.gameStatus === 'finished') {
                this.resetGame();
            }
        }, 3000);
    }

    showNotification(message, type = 'info') {
        // Simple notification system
        console.log(`${type.toUpperCase()}: ${message}`);
        // TODO: Implement proper notification UI
    }

    resetGame() {
        this.gameState = {
            board: Array(9).fill(null),
            isMyTurn: false,
            mySymbol: null,
            gameStatus: 'waiting',
            roomId: null
        };
        this.renderBoard();
        this.updateGameUI();
    }
}

// Initialize the game when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    console.log('Initializing Tic-Tac-Toe client...');
    window.game = new TicTacToeClient();
});