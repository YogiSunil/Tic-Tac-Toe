# 🎮 Tic-Tac-Toe Multiplayer with Socket.IO

A real-time multiplayer Tic-Tac-Toe game built with **Node.js**, **Express**, and **Socket.IO** featuring matchmaking, spectator mode, and live chat.

## ✨ Features

### 🎯 Core Gameplay
- **Real-time multiplayer** gaming
- **Automatic matchmaking** system
- **Turn-based gameplay** with validation
- **Win/Draw detection** with instant results
- **Game state synchronization** across all clients

### 👥 Social Features
- **Live chat** during games
- **Spectator mode** to watch ongoing games
- **Random spectating** to join any active game
- **Player disconnection** handling

### 📊 Analytics & Monitoring
- **Game statistics** tracking
- **Live game monitoring** 
- **REST API endpoints** for stats
- **Connection status** indicators

### 💻 Technical Features
- **Responsive design** for all devices
- **Modern UI/UX** with animations
- **Error handling** and validation
- **Clean code architecture**

## 🚀 Quick Start

### Prerequisites
- Node.js (v14 or higher)
- npm or yarn

### Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd tictactoe-socketio
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Start the server**
   ```bash
   npm start
   ```

4. **Open your browser**
   ```
   http://localhost:3000
   ```

## 🎮 How to Play

### For Players
1. **Join the Game**: Click "Play Now" to enter matchmaking queue
2. **Wait for Opponent**: The system will automatically match you with another player
3. **Play Your Turn**: Click on empty cells when it's your turn
4. **Chat**: Use the chat feature to communicate during the game
5. **Play Again**: After a game ends, click "Play Again" to re-enter the queue

### For Spectators
1. **Watch Games**: Click "Spectate Random" to watch a live game
2. **Switch Games**: Use the spectate button to join different games
3. **No Interaction**: Spectators can watch but cannot make moves

## 📡 API Endpoints

### REST API
- `GET /health` - Server health check
- `GET /api/stats` - Game statistics
- `GET /api/games` - List of active games

### Socket.IO Events

#### Client → Server
- `joinQueue` - Join matchmaking queue
- `makeMove` - Make a game move
- `spectateRandom` - Start spectating a random game  
- `chatMessage` - Send chat message
- `getStats` - Request statistics
- `getRooms` - Request room list

#### Server → Client
- `gameUpdate` - Game state updates
- `spectateUpdate` - Spectator game updates
- `chatMessage` - Chat message broadcast
- `statsUpdate` - Statistics data
- `roomsUpdate` - Room list data
- `error` - Error messages
- `moveError` - Move validation errors

## 🏗️ Architecture

### Backend Structure
```
app.js                 # Main server file
├── Express setup      # HTTP server and static files
├── Socket.IO setup    # Real-time communication
├── Game logic         # Matchmaking, moves, validation
├── Chat system        # Real-time messaging
└── Statistics         # Game tracking and APIs
```

### Frontend Structure
```
static/
├── index.html         # Main HTML structure
├── style.css          # Responsive CSS styling
└── client.js          # Socket.IO client and game logic
```

### Key Components
- **Game State Management**: Centralized state with validation
- **Real-time Communication**: Socket.IO for instant updates
- **Matchmaking System**: Automatic player pairing
- **Spectator System**: Live game watching
- **Chat System**: In-game messaging
- **Statistics Tracking**: Game analytics

## 🎨 UI/UX Features

- **Modern Design**: Clean, responsive interface
- **Visual Feedback**: Hover effects and animations
- **Status Indicators**: Connection and game status
- **Notifications**: Toast-style error and success messages
- **Mobile Friendly**: Fully responsive design
- **Accessibility**: Keyboard navigation support

## 🔧 Configuration

### Environment Variables
```bash
PORT=3000              # Server port (default: 3000)
```

### Customization Options
- Modify `PORT` in `app.js` for different server port
- Update styling in `static/style.css`
- Adjust game logic in server-side functions
- Customize client behavior in `static/client.js`

## 📈 Statistics Tracked

- **Total Games**: All games ever created
- **Active Games**: Currently running games
- **Completed Games**: Finished games count
- **Total Moves**: All moves made across games
- **Connected Users**: Current online users
- **Waiting Players**: Players in matchmaking queue

## 🛠️ Development

### Project Structure
```
tictactoe-socketio/
├── package.json       # Dependencies and scripts
├── app.js            # Main server application
├── static/           # Client-side files
│   ├── index.html    # HTML structure
│   ├── style.css     # Styling
│   └── client.js     # JavaScript logic
└── README.md         # This file
```

### Scripts
```bash
npm start             # Start the server
npm run dev           # Start with nodemon (if installed)
```

### Adding Features
1. **Server-side**: Add logic to `app.js`
2. **Client-side**: Update `static/client.js`
3. **Styling**: Modify `static/style.css`
4. **UI**: Update `static/index.html`

## 🔒 Security Features

- **Input validation** on all moves
- **Game state verification** 
- **User authentication** per socket
- **Move authorization** checks
- **XSS protection** in chat messages
- **Rate limiting** ready for implementation

## 🌟 Future Enhancements

- [ ] User accounts and authentication
- [ ] Player rankings and leaderboards  
- [ ] Tournament mode
- [ ] Private rooms with invite codes
- [ ] Game replay system
- [ ] Mobile app version
- [ ] AI opponent option
- [ ] Custom board themes
- [ ] Sound effects and music
- [ ] Game history tracking

## 📄 License

This project is open source and available under the MIT License.

## 🤝 Contributing

Contributions are welcome! Please feel free to submit pull requests or open issues for bugs and feature requests.

---

**Made with ❤️ using Node.js, Express, and Socket.IO**