// Firebase config
const firebaseConfig = {
    apiKey: "AIzaSyChsqNG94aYDEUsK7UNNo2tBy9X7MTdQdI",
    authDomain: "schess-sd.firebaseapp.com",
    projectId: "schess-sd",
    storageBucket: "schess-sd.firebasestorage.app",
    messagingSenderId: "1082928435462",
    appId: "1:1082928435462:web:7e3d0777c2320d2f258e87",
    measurementId: "G-TJ4MEYP6ZY"
  };
  
  firebase.initializeApp(firebaseConfig);
  const auth = firebase.auth();
  const db = firebase.database();
  
  // Handle authentication state changes
  auth.onAuthStateChanged((user) => {
    if (user) {
      userUid = user.uid;
      console.log('User is signed in:', userUid);
      document.getElementById("auth").style.display = "none";
      document.getElementById("game").style.display = "block";
      document.getElementById("logoutBtn").style.display = "inline-block";
      document.getElementById("user-profile").style.display = "block";
      document.getElementById("status").innerText = "Welcome back! Select a game mode to continue.";

      // Fetch and display user ratings
      fetchUserRatings().then(() => {
        displayUserProfile();
      });
    } else {
      userUid = null;
      userRatings = {};
      console.log('User is signed out');
      document.getElementById("game").style.display = "none";
      document.getElementById("auth").style.display = "block";
      document.getElementById("logoutBtn").style.display = "none";
      document.getElementById("user-profile").style.display = "none";
    }
  });
  
  // Connect to backend
  const socket = io("https://schessbackend.onrender.com", {
    transports: ['websocket', 'polling'],
    timeout: 20000,
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1000
  }); // Your Render backend
  
  let userUid = null;
  let gameId = null;
  let game = new Chess();
  let board = null;
  let whiteTime = 300, blackTime = 300;
  let timerInterval = null;
  let selectedTimeControl = null;
  let isPracticeMode = false;
  let stockfish = null;
  let selectedDifficulty = null;
  let isPlayerTurn = true;
  let selectedSquare = null;
  let highlightedSquares = [];
  let moveHistory = [];
  let currentEvaluation = 0;
  let gamePlayers = []; // Store players for rating updates
  let isWhite = false; // Track player's color

  let currentPuzzle = null;
  let soundEnabled = true;

  let disconnectionTimer = null;
  let isDisconnected = false;

  // Notification functions
  function showToast(message, type = 'info', duration = 3000) {
    Toastify({
      text: message,
      duration: duration,
      gravity: "top",
      position: "right",
      style: {
        background: type === 'success' ? "linear-gradient(to right, #00b09b, #96c93d)" :
                    type === 'error' ? "linear-gradient(to right, #ff5f6d, #ffc371)" :
                    type === 'warning' ? "linear-gradient(to right, #ff9a56, #ff6b6b)" :
                    "linear-gradient(to right, #667eea, #764ba2)",
      },
      stopOnFocus: true,
    }).showToast();
  }

  function showSweetAlert(title, text, icon = 'info', confirmButtonText = 'OK') {
    return Swal.fire({
      title: title,
      text: text,
      icon: icon,
      confirmButtonText: confirmButtonText,
      background: 'rgba(0, 0, 0, 0.9)',
      color: '#fff',
      confirmButtonColor: '#667eea',
    });
  }

  // Sound effects
  function playSound(soundType) {
    if (!soundEnabled) return;

    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);

    switch(soundType) {
      case 'move':
        oscillator.frequency.setValueAtTime(800, audioContext.currentTime);
        oscillator.frequency.setValueAtTime(600, audioContext.currentTime + 0.1);
        gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.3);
        oscillator.start(audioContext.currentTime);
        oscillator.stop(audioContext.currentTime + 0.3);
        break;
      case 'capture':
        oscillator.frequency.setValueAtTime(400, audioContext.currentTime);
        oscillator.frequency.setValueAtTime(300, audioContext.currentTime + 0.1);
        gainNode.gain.setValueAtTime(0.4, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.4);
        oscillator.start(audioContext.currentTime);
        oscillator.stop(audioContext.currentTime + 0.4);
        break;
      case 'check':
        oscillator.frequency.setValueAtTime(1000, audioContext.currentTime);
        oscillator.frequency.setValueAtTime(1200, audioContext.currentTime + 0.1);
        gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
        oscillator.start(audioContext.currentTime);
        oscillator.stop(audioContext.currentTime + 0.5);
        break;
    }
  }

  // Unicode chess piece symbols for fallback
  const unicodePieces = {
    'wP': '♙', 'wR': '♖', 'wN': '♘', 'wB': '♗', 'wQ': '♕', 'wK': '♔',
    'bP': '♟', 'bR': '♜', 'bN': '♞', 'bB': '♝', 'bQ': '♛', 'bK': '♚'
  };

  // Socket connection event handlers
  socket.on('connect', () => {
    console.log('Connected to server');
    if (isDisconnected) {
      handleReconnection();
    } else {
      document.getElementById("status").innerText = "Connected to server";
    }
  });

  socket.on('disconnect', () => {
    console.log('Disconnected from server');
    handleDisconnection();
  });

  socket.on('connect_error', (error) => {
    console.error('Connection error:', error);
    document.getElementById("status").innerText = "Connection failed. Please refresh and try again.";
  });

  socket.on('error', (error) => {
    console.error('Socket error:', error);
    document.getElementById("status").innerText = "Connection error occurred.";
  });
  
  function startTimer() {
    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      if (game.turn() === 'w') whiteTime--; else blackTime--;
      document.getElementById("timer").innerText = `Time Left: ${formatTime(whiteTime)} | ${formatTime(blackTime)}`;
      if (whiteTime <= 0 || blackTime <= 0) {
        clearInterval(timerInterval);
        alert("Time over! Game ended.");
      }
    }, 1000);
  }
  
  function formatTime(sec){ return `${Math.floor(sec/60).toString().padStart(2,'0')}:${(sec%60).toString().padStart(2,'0')}`; }

  // Visual feedback functions
  function animateMove(from, to) {
    // Add visual feedback for the move
    const fromElement = document.querySelector(`#board .square-${from}`);
    const toElement = document.querySelector(`#board .square-${to}`);

    if (fromElement) {
      fromElement.classList.add('last-move');
      setTimeout(() => fromElement.classList.remove('last-move'), 1000);
    }

    if (toElement) {
      toElement.classList.add('last-move');
      setTimeout(() => toElement.classList.remove('last-move'), 1000);
    }
  }

  // Move history functions
  function updateMoveHistory(move, fen) {
    const moveNumber = Math.floor((moveHistory.length / 2) + 1);
    const isWhiteMove = moveHistory.length % 2 === 0;

    if (isWhiteMove) {
      moveHistory.push({ moveNumber, white: move, fen });
    } else {
      moveHistory[moveHistory.length - 1].black = move;
      moveHistory[moveHistory.length - 1].fen = fen;
    }

    displayMoveHistory();
  }

  function displayMoveHistory() {
    const historyElement = document.getElementById('move-history');
    if (!historyElement) return;

    historyElement.innerHTML = '';

    moveHistory.forEach((movePair, index) => {
      const moveDiv = document.createElement('div');
      moveDiv.className = 'move-pair';

      const moveNumber = document.createElement('span');
      moveNumber.className = 'move-number';
      moveNumber.textContent = movePair.moveNumber + '.';

      const whiteMove = document.createElement('span');
      whiteMove.textContent = movePair.white || '...';
      whiteMove.className = 'white-move';

      const blackMove = document.createElement('span');
      blackMove.textContent = movePair.black || '...';
      blackMove.className = 'black-move';

      moveDiv.appendChild(moveNumber);
      moveDiv.appendChild(whiteMove);
      moveDiv.appendChild(blackMove);

      // Add click handler to replay moves
      moveDiv.onclick = () => replayToMove(index);

      historyElement.appendChild(moveDiv);
    });

    historyElement.scrollTop = historyElement.scrollHeight;
  }

  function replayToMove(moveIndex) {
    if (!board || !game) return;

    // Reset to initial position
    game.reset();

    // Replay moves up to the selected move
    for (let i = 0; i <= moveIndex; i++) {
      const movePair = moveHistory[i];
      if (movePair.white) game.move(movePair.white);
      if (movePair.black) game.move(movePair.black);
    }

    board.position(game.fen());
    showToast(`Replayed to move ${moveIndex + 1}`, 'info');
  }

  function exportPGN() {
    if (moveHistory.length === 0) {
      showToast('No moves to export', 'warning');
      return;
    }

    let pgn = '[Event "Schess Game"]\n';
    pgn += `[Date "${new Date().toISOString().split('T')[0]}"]\n`;
    pgn += '[White "Player 1"]\n';
    pgn += '[Black "Player 2"]\n\n';

    moveHistory.forEach((movePair, index) => {
      if (index > 0) pgn += ' ';
      pgn += movePair.moveNumber + '.';
      if (movePair.white) pgn += ' ' + movePair.white;
      if (movePair.black) pgn += ' ' + movePair.black;
    });

    // Copy to clipboard
    navigator.clipboard.writeText(pgn).then(() => {
      showToast('PGN copied to clipboard!', 'success');
    }).catch(() => {
      showSweetAlert('PGN Export', pgn, 'info', 'Copy');
    });
  }



  // Disconnection handling
  function handleDisconnection() {
    isDisconnected = true;
    showToast('❌ Disconnected from server!', 'error', 5000);
    document.getElementById("status").innerText = "⚠️ Disconnected from server - attempting to reconnect...";
    document.getElementById("status").style.color = "#dc3545";

    // Start countdown for auto-resign
    let countdown = 30; // 30 seconds
    disconnectionTimer = setInterval(() => {
      countdown--;
      document.getElementById("status").innerText = `⚠️ Disconnected - Auto-resign in ${countdown} seconds`;

      if (countdown <= 0) {
        clearInterval(disconnectionTimer);
        if (gameId && !isPracticeMode) {
          socket.emit("resign", { gameId });
          showToast('Auto-resigned due to disconnection', 'warning');
        }
      }
    }, 1000);
  }

  function handleReconnection() {
    isDisconnected = false;
    clearInterval(disconnectionTimer);
    disconnectionTimer = null;
    showToast('✅ Reconnected to server!', 'success');

    // If we have an active game, sync the board position
    if (gameId && !isPracticeMode) {
      console.log('Syncing game state after reconnection...');

      // Fetch current game state from Firebase
      const gameRef = db.ref(`games/${gameId}`);
      gameRef.once('value', (snapshot) => {
        const gameData = snapshot.val();
        if (gameData && gameData.fen) {
          console.log('Updating board position:', gameData.fen);
          game.load(gameData.fen);
          if (board) {
            board.position(gameData.fen);
          }
          document.getElementById("status").innerText = "Game synced - Your turn";
        } else {
    document.getElementById("status").innerText = "Connected to server";
        }
      });
    } else {
      document.getElementById("status").innerText = "Connected to server";
    }

    document.getElementById("status").style.color = "#28a745";
  }

  // Move dots for possible moves
  function showMoveDots(square) {
    if (!board || !game) return;

    // Clear previous dots
    clearMoveDots();

    // Get possible moves from this square
    const moves = game.moves({ square: square, verbose: true });

    moves.forEach(move => {
      const targetSquare = document.querySelector(`#board .square-${move.to}`);
      if (targetSquare) {
        // Create a dot element
        const dot = document.createElement('div');
        dot.className = 'move-dot';

        // Style the dot
        dot.style.position = 'absolute';
        dot.style.width = '16px';
        dot.style.height = '16px';
        dot.style.borderRadius = '50%';
        dot.style.backgroundColor = 'rgba(0, 255, 0, 0.8)';
        dot.style.border = '2px solid rgba(255, 255, 255, 0.8)';
        dot.style.top = '50%';
        dot.style.left = '50%';
        dot.style.transform = 'translate(-50%, -50%)';
        dot.style.zIndex = '10';
        dot.style.cursor = 'pointer';

        // Also add move-dest class to the square for better highlighting
        targetSquare.classList.add('move-dest');

        // Make square clickable
        targetSquare.style.cursor = 'pointer';
        targetSquare.appendChild(dot);

        // Add click handler to the square
        targetSquare.addEventListener('click', () => {
          clearMoveDots();
          // Trigger the move by simulating a drop on the target square
          const sourceSquare = square;
          handleMove(sourceSquare, move.to);
        });

        // Add click handler to the dot
        dot.addEventListener('click', () => {
          clearMoveDots();
          // Trigger the move by simulating a drop on the target square
          const sourceSquare = square;
          handleMove(sourceSquare, move.to);
        });
      }
    });
  }

  function clearMoveDots() {
    // Remove all move dots
    const dots = document.querySelectorAll('.move-dot');
    dots.forEach(dot => dot.remove());

    // Remove move-dest highlighting and reset square cursors
    const squares = document.querySelectorAll('#board .square-55d63');
    squares.forEach(square => {
      square.style.cursor = 'default';
      square.classList.remove('move-dest');
    });
  }

  // Promotion popup function
  function showPromotionPopup(from, to, mode) {
    const piece = game.get(from);
    const isWhite = piece.color === 'w';

    // Create promotion options
    const promotionPieces = isWhite ? ['q', 'r', 'b', 'n'] : ['q', 'r', 'b', 'n'];

    Swal.fire({
      title: 'Pawn Promotion',
      text: 'Choose a piece to promote your pawn to:',
      background: 'rgba(30, 41, 59, 0.95)',
      color: '#e2e8f0',
      backdrop: 'rgba(0, 0, 0, 0.7)',
      showCancelButton: false,
      showConfirmButton: false,
      customClass: {
        popup: 'dark-popup promotion-popup'
      },
      html: `
        <div class="promotion-options">
          ${promotionPieces.map(piece => `
            <button class="promotion-btn" data-piece="${piece}">
              <img src="img/chess/${isWhite ? 'w' : 'b'}${piece.toUpperCase()}.svg" alt="${piece}" style="width: 60px; height: 60px;">
            </button>
          `).join('')}
        </div>
      `,
      didOpen: () => {
        // Add click handlers to promotion buttons
        document.querySelectorAll('.promotion-btn').forEach(btn => {
          btn.addEventListener('click', (e) => {
            const selectedPiece = e.currentTarget.dataset.piece;
            Swal.close();

            // Make the move with promotion
            if (mode === 'practice') {
              makePracticeMove(from, to, selectedPiece);
            } else if (mode === 'puzzle') {
              makePuzzleMoveWithPromotion(from, to, selectedPiece);
            } else {
              makeMultiplayerMove(from, to, selectedPiece);
            }
          });
        });
      }
    });
  }

  // Helper function for practice mode moves with promotion
  function makePracticeMove(from, to, promotion) {
    const move = game.move({ from, to, promotion });
    if (move) {
      // Play sound effect
      if (move.captured) {
        playSound('capture');
      } else {
        playSound('move');
      }

      // Check for check
      if (game.in_check()) {
        playSound('check');
        showToast('Check!', 'warning');
      }

      // Add move animation
      animateMove(from, to);

      // Update move history
      updateMoveHistory(move.san, game.fen());

      board.position(game.fen());
      isPlayerTurn = false;
      document.getElementById("status").innerText = "Stockfish is thinking...";
      document.getElementById("board").classList.add("game-active");

      // Check for game end
      if (game.game_over()) {
        handleGameEnd();
        return;
      }

      // Let Stockfish make its move after a short delay
      setTimeout(() => {
        if (stockfish) {
          getStockfishMove();
        } else {
          console.error('Stockfish not available, making random move instead');
          // Fallback to random move
          const legalMoves = game.moves({ verbose: true });
          if (legalMoves.length > 0) {
            const randomMove = legalMoves[Math.floor(Math.random() * legalMoves.length)];
            const move = game.move({
              from: randomMove.from,
              to: randomMove.to,
              promotion: randomMove.promotion || 'q'
            });
            if (move) {
              board.position(game.fen());
              isPlayerTurn = true;
              document.getElementById("status").innerText = "Your turn";
              showToast(`Stockfish played ${move.san} (random)`, 'info', 2000);
              updateMoveHistory(move.san, game.fen());
            }
          }
        }
      }, 1000);
    }
  }

  // Helper function for multiplayer moves with promotion
  function makeMultiplayerMove(from, to, promotion) {
    const move = game.move({ from, to, promotion });
    if (move) {
      // Play sound effect
      if (move.captured) {
        playSound('capture');
      } else {
        playSound('move');
      }

      // Check for check
      if (game.in_check()) {
        playSound('check');
        showToast('Check!', 'warning');
      }

      // Add move animation
      animateMove(from, to);

      // Update move history
      updateMoveHistory(move.san, game.fen());

      socket.emit("move", { gameId, from, to, promotion });

      // Check for game end after a delay to allow the opponent to receive the move
      setTimeout(() => {
        if (game.game_over()) {
          let winner = null;
          let loser = null;

          if (game.in_checkmate()) {
            // The player who just moved delivered checkmate
            winner = userUid;
            // Server will automatically detect checkmate and end the game
            document.getElementById("status").innerText = "Checkmate! You win!";
            clearInterval(timerInterval);
            document.getElementById("newGameBtn").style.display = "inline-block";
            document.getElementById("exportGameBtn").style.display = "inline-block";
            document.getElementById("board").classList.add("game-ended");
            showToast('Checkmate! You win!', 'success');
          } else if (game.in_stalemate()) {
            // Server will automatically detect draw and end the game
            document.getElementById("status").innerText = "Stalemate! Game is a draw.";
            clearInterval(timerInterval);
            document.getElementById("newGameBtn").style.display = "inline-block";
            document.getElementById("exportGameBtn").style.display = "inline-block";
            document.getElementById("board").classList.add("game-ended");
            showToast('Stalemate! Draw.', 'info');
          } else if (game.in_draw()) {
            // Server will automatically detect draw and end the game
            document.getElementById("status").innerText = "Draw!";
            clearInterval(timerInterval);
            document.getElementById("newGameBtn").style.display = "inline-block";
            document.getElementById("exportGameBtn").style.display = "inline-block";
            document.getElementById("board").classList.add("game-ended");
            showToast('Draw by repetition or insufficient material!', 'info');
          }

          // Game ended - no refresh needed
        }
      }, 100);
    }
  }

  // Enhanced Puzzle System with Glicko-2 Rating
  let puzzleGame = new Chess();
  let puzzleBoard = null;
  let puzzleSolution = [];
  let currentSolutionIndex = 0;
  let correctSideToMove = 'w';
  let currentOrientation = 'white';
  let usedHint = false;
  let incorrectMoves = 0;
  let userRatings = {};

  // Simple Elo Rating System
  const DEFAULT_RATING = 1200;
  const K_FACTOR = 32;

  function calculateEloRatingChange(playerRating, opponentRating, result) {
    // result: 1 for win, 0.5 for draw, 0 for loss
    const expectedScore = 1 / (1 + Math.pow(10, (opponentRating - playerRating) / 400));
    return Math.round(K_FACTOR * (result - expectedScore));
  }

  function updatePuzzleRating(currentRating, puzzleRating, isCorrect, usedHint) {
    let result;
    if (isCorrect && !usedHint) {
      result = 1; // Win
    } else if (!isCorrect && usedHint) {
      result = 0; // Loss
    } else if (!isCorrect) {
      result = 0; // Loss
    } else {
      return currentRating; // No change if solved with hint
    }

    const ratingChange = calculateEloRatingChange(currentRating, puzzleRating, result);
    return Math.max(800, Math.min(2800, currentRating + ratingChange)); // Clamp between 800-2800
  }

  // Fetch user ratings from server
  async function fetchUserRatings() {
    if (!userUid) return;

    try {
      const response = await fetch(`https://schessbackend.onrender.com/api/user/${userUid}/ratings`);
      const data = await response.json();

      if (data.success) {
        userRatings = data.ratings;
        displayUserProfile();
      }
    } catch (error) {
      console.error('Error fetching user ratings:', error);
    }
  }

  // Display user profile with current rating
  function displayUserProfile() {
    const profileElement = document.getElementById('user-profile');
    const ratingElement = document.getElementById('user-rating-display');

    if (!profileElement || !ratingElement) return;

    // For puzzles, we use a single rating, for multiplayer we use time controls
    if (Object.keys(userRatings).length > 0) {
      // Find the highest rating or most recent time control
      let highestRating = 0;
      let bestTimeControl = '';

      Object.entries(userRatings).forEach(([timeControl, rating]) => {
        if (typeof rating === 'number' && rating > highestRating) {
          highestRating = rating;
          bestTimeControl = timeControl;
        }
      });

      if (highestRating > 0) {
        ratingElement.textContent = `${highestRating} (${bestTimeControl})`;
        profileElement.style.display = 'block';
      } else {
        ratingElement.textContent = 'Unrated';
        profileElement.style.display = 'block';
      }
    } else {
      // Fallback: fetch current rating from Firebase
      const user = auth.currentUser;
      if (user) {
        const userRef = database.ref(`users/${user.uid}/rating`);
        userRef.once('value').then(snapshot => {
          const rating = snapshot.val() || DEFAULT_RATING;
          ratingElement.textContent = `${rating} (Puzzles)`;
          profileElement.style.display = 'block';
        });
      }
    }
  }

  function updatePuzzleStatus() {
    var moveColor = puzzleGame.turn() === 'w' ? 'White' : 'Black';
    var statusText = moveColor + " to move";

    if (puzzleGame.game_over()) {
      if (puzzleGame.in_checkmate()) {
        statusText = "Checkmate!";
      } else if (puzzleGame.in_stalemate()) {
        statusText = "Stalemate!";
      } else if (puzzleGame.in_draw()) {
        statusText = "Draw!";
      }
    }

    document.getElementById("status").innerText = statusText;
  }

  function onPuzzleDragStart(source, piece) {
    if (puzzleGame.game_over()) return false;
    if (puzzleGame.turn() !== correctSideToMove) return false;
    if ((correctSideToMove === 'w' && piece.startsWith('b')) ||
        (correctSideToMove === 'b' && piece.startsWith('w'))) {
      return false;
    }
    return true;
  }

  function onPuzzleDrop(source, target) {
    var piece = puzzleGame.get(source);
    var isPromotion = piece.type === 'p' &&
                      ((piece.color === 'w' && target[1] === '8') ||
                       (piece.color === 'b' && target[1] === '1'));

    if (isPromotion) {
      // Show SweetAlert dialog for promotion choice
      Swal.fire({
        title: 'Promote Pawn',
        html: `
          <div class="promotion-options">
            <button class="promotion-option" data-piece="q"><img src="img/chess/${piece.color === 'w' ? 'wQ' : 'bQ'}.svg" alt="Queen"></button>
            <button class="promotion-option" data-piece="r"><img src="img/chess/${piece.color === 'w' ? 'wR' : 'bR'}.svg" alt="Rook"></button>
            <button class="promotion-option" data-piece="n"><img src="img/chess/${piece.color === 'w' ? 'wN' : 'bN'}.svg" alt="Knight"></button>
            <button class="promotion-option" data-piece="b"><img src="img/chess/${piece.color === 'w' ? 'wB' : 'bB'}.svg" alt="Bishop"></button>
          </div>
        `,
        showConfirmButton: false,
        background: 'rgba(30, 41, 59, 0.95)',
        color: '#e2e8f0',
        didOpen: () => {
          // Add click handlers for promotion options
          document.querySelectorAll('.promotion-option').forEach(button => {
            button.addEventListener('click', () => {
              var promotion = button.getAttribute('data-piece');
              Swal.close();
              setTimeout(() => {
                completePuzzleMove(source, target, promotion);
              }, 500);
            });
          });
        }
      });
      return 'snapback';
    } else {
      completePuzzleMove(source, target);
      return;
    }
  }

  function completePuzzleMove(source, target, promotion = 'q') {
    const move = puzzleGame.move({ from: source, to: target, promotion: promotion });
    if (move === null) return 'snapback';

    const moveStr = move.from + move.to + (move.promotion ? move.promotion : '');
    const expectedMove = puzzleSolution[currentSolutionIndex];

    if (expectedMove && (moveStr === expectedMove || moveStr + '+' === expectedMove || moveStr + '#' === expectedMove)) {
      currentSolutionIndex++;
      showToast('Correct move!', 'success');
      updatePuzzleStatus();
      updateMoveHistory(move.san, puzzleGame.fen());

      if (currentSolutionIndex === puzzleSolution.length) {
        // Update rating when puzzle is solved
        const user = auth.currentUser;
        if (user) {
          const puzzleRating = parseInt(document.getElementById('puzzle-info').innerHTML.match(/Puzzle Rating:\s*(\d+)/)?.[1] || '1500');
          updatePuzzleRatingForUser(user.uid, puzzleRating, true, usedHint);
        }

        showToast('Puzzle solved! Well done!', 'success');
        triggerConfetti();
        setTimeout(() => {
          loadLichessPuzzle();
        }, 3000);
      } else if (puzzleGame.turn() !== correctSideToMove) {
        setTimeout(autoPuzzleMove, 1000);
      }
    } else {
      incorrectMoves++;
      showToast('Wrong move. Try again!', 'error');
      puzzleGame.undo();
    }

    if (puzzleBoard) {
      puzzleBoard.position(puzzleGame.fen());
    }
  }

  function autoPuzzleMove() {
    if (currentSolutionIndex < puzzleSolution.length && puzzleGame.turn() !== correctSideToMove) {
      const moveStr = puzzleSolution[currentSolutionIndex];
      const from = moveStr.slice(0, 2);
      const to = moveStr.slice(2, 4);
      const promotion = moveStr.length > 4 ? moveStr.slice(4) : 'q';

      const move = puzzleGame.move({ from: from, to: to, promotion: promotion });
      if (move) {
        updateMoveHistory(move.san, puzzleGame.fen());
        if (puzzleBoard) {
          puzzleBoard.position(puzzleGame.fen());
        }
        currentSolutionIndex++;
        updatePuzzleStatus();

        if (currentSolutionIndex === puzzleSolution.length) {
          showToast('Computer completed the solution!', 'info');
        }
      }
    }
  }

  function showPuzzleHint() {
    if (!puzzleSolution || puzzleSolution.length === 0) {
      showToast('No hint available', 'warning');
      return;
    }

    usedHint = true;
    const nextMove = puzzleSolution[currentSolutionIndex];
    if (nextMove) {
      showSweetAlert('Hint', `Try: ${nextMove}`, 'info');
    }
  }

  function updatePuzzleRatingForUser(userId, puzzleRating, isCorrect, usedHint) {
    const userRef = database.ref(`users/${userId}/rating`);

    userRef.once('value').then(snapshot => {
      const currentRating = snapshot.val() || DEFAULT_RATING;
      const newRating = updatePuzzleRating(currentRating, puzzleRating, isCorrect, usedHint);

      if (newRating !== currentRating) {
        userRef.set(newRating).then(() => {
          const ratingChange = newRating - currentRating;
          const changeText = ratingChange > 0 ? `+${ratingChange}` : ratingChange;
          showToast(`Rating updated: ${newRating} (${changeText})`, 'info');
          console.log(`User rating updated: ${currentRating} -> ${newRating}`);
        }).catch(error => {
          console.error('Error updating rating:', error);
        });
      }
    });
  }

  function triggerConfetti() {
    // Simple confetti effect
    for (let i = 0; i < 50; i++) {
      setTimeout(() => {
        const confetti = document.createElement('div');
        confetti.style.position = 'fixed';
        confetti.style.left = Math.random() * window.innerWidth + 'px';
        confetti.style.top = '-10px';
        confetti.style.width = '10px';
        confetti.style.height = '10px';
        confetti.style.background = ['#ff6b6b', '#4ecdc4', '#45b7d1', '#f9ca24', '#f0932b'][Math.floor(Math.random() * 5)];
        confetti.style.borderRadius = '50%';
        confetti.style.zIndex = '9999';
        document.body.appendChild(confetti);

        const animation = confetti.animate([
          { transform: 'translateY(0px) rotate(0deg)', opacity: 1 },
          { transform: `translateY(${window.innerHeight}px) rotate(${Math.random() * 360}deg)`, opacity: 0 }
        ], {
          duration: 2000 + Math.random() * 1000,
          easing: 'ease-out'
        });

        animation.onfinish = () => {
          document.body.removeChild(confetti);
        };
      }, i * 50);
    }
  }

  async function loadLichessPuzzle() {
    try {
      showToast('Loading puzzle from Lichess...', 'info');

      // Try to load daily puzzle first
      let response = await fetch('https://lichess.org/api/puzzle/daily');
      let data = await response.json();

      if (!data.puzzle) {
        // Fallback to next puzzle if daily is not available
        response = await fetch('https://lichess.org/api/puzzle/next');
        data = await response.json();
      }

      if (data.puzzle && data.game) {
        const puzzle = data.puzzle;
        puzzleSolution = puzzle.solution || [];
        currentSolutionIndex = 0;
        usedHint = false;
        incorrectMoves = 0;

        // Load the game position
        const gameData = data.game;
        const fen = gameData.fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

        // Reset puzzle game and load position
        puzzleGame = new Chess();
        puzzleGame.load(fen);

        // Determine correct side to move
        correctSideToMove = puzzleGame.turn();
        currentOrientation = (correctSideToMove === 'w' ? 'white' : 'black');

        // Initialize or update board
        if (puzzleBoard) {
          puzzleBoard.destroy();
        }

        const config = {
          position: fen,
          orientation: currentOrientation,
          draggable: false,
          onDragStart: onPuzzleDragStart,
          onDrop: onPuzzleDrop,
          pieceTheme: function(piece) {
            return `img/chess/${piece}.svg`;
          }
        };

        puzzleBoard = Chessboard('board', config);

        // Update UI
        document.getElementById('puzzle-info').innerHTML = `
          <div style="margin-bottom: 15px;">
            <strong>Puzzle Rating:</strong> ${puzzle.rating || 'Unknown'}
          </div>
          <div style="margin-bottom: 15px;">
            <strong>Themes:</strong> ${puzzle.themes ? puzzle.themes.join(', ') : 'General tactics'}
          </div>
          <div style="color: #10b981; font-weight: bold;">
            Find the best move sequence!
          </div>
        `;

        // Show game elements
        document.getElementById("board").style.display = "block";
        document.getElementById("game-controls").style.display = "block";
        document.getElementById("move-history-panel").style.display = "block";
        document.getElementById('hintBtn').style.display = 'inline-block';

        // Reset move history for puzzle
        moveHistory = [];
        displayMoveHistory();

        updatePuzzleStatus();
        showToast('Lichess puzzle loaded!', 'success');
      } else {
        throw new Error('Invalid puzzle data');
      }
    } catch (error) {
      console.error('Error loading Lichess puzzle:', error);
      showToast('Failed to load puzzle. Using local fallback.', 'warning');

      // Fallback to simple puzzle
      loadFallbackPuzzle();
    }
  }

  function loadFallbackPuzzle() {
    const puzzles = [
      {
        fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 4',
        solution: ['Nc6', 'Nxe4'],
        description: 'White has just played Bc4, attacking the f7 square. What should Black do?',
        rating: 1200
      },
      {
        fen: 'rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3',
        solution: ['Bc4'],
        description: 'White has developed the knight to f3. What\'s the best next move?',
        rating: 1000
      }
    ];

    const puzzle = puzzles[Math.floor(Math.random() * puzzles.length)];
    currentPuzzle = puzzle;
    puzzleSolution = puzzle.solution || [];
    currentSolutionIndex = 0;

    game = new Chess();
    game.load(puzzle.fen);

    if (board) {
      board.destroy();
    }

    board = Chessboard('board', {
      position: puzzle.fen,
      draggable: true,
      onDrop: handlePuzzleMove,
      pieceTheme: function(piece) {
        return `img/chess/${piece}.svg`;
      }
    });

    document.getElementById('puzzle-info').innerHTML = `
      <div style="margin-bottom: 15px;">
        <strong>Puzzle Rating:</strong> ${puzzle.rating || 'Unknown'}
      </div>
      <div style="margin-bottom: 15px;">
        <p>${puzzle.description}</p>
      </div>
      <div style="color: #10b981; font-weight: bold;">
        Find the best move!
      </div>
    `;

    document.getElementById("board").style.display = "block";
    document.getElementById("game-controls").style.display = "block";
    document.getElementById("move-history-panel").style.display = "block";
    document.getElementById('hintBtn').style.display = 'inline-block';
    document.getElementById("status").innerText = "Solve the puzzle!";

    // Reset move history for puzzle
    moveHistory = [];
    displayMoveHistory();

    showToast('Fallback puzzle loaded!', 'success');
  }

  function handlePuzzleMove(source, target) {
    if (game.game_over()) return 'snapback';

    // Check if this is a pawn promotion
    const piece = game.get(source);
    const isPromotion = piece && piece.type === 'p' && ((piece.color === 'w' && target[1] === '8') || (piece.color === 'b' && target[1] === '1'));

    if (isPromotion) {
      // Show promotion popup for puzzles
      showPromotionPopup(source, target, 'puzzle');
      return 'snapback';
    }

    const move = game.move({ from: source, to: target, promotion: 'q' });
    if (move === null) return 'snapback';

    // Check if move is part of the solution
    const moveSAN = move.san;
    const expectedMove = puzzleSolution[currentSolutionIndex];

    if (expectedMove && (moveSAN === expectedMove || moveSAN + '+' === expectedMove || moveSAN + '#' === expectedMove)) {
      currentSolutionIndex++;

      // Update move history
      updateMoveHistory(moveSAN, game.fen);

      // Play sound
      playSound('move');

      board.position(game.fen);

      // Check if puzzle is solved
      if (currentSolutionIndex >= puzzleSolution.length) {
        document.getElementById("status").innerText = "Puzzle solved! 🎉";
        showToast('Puzzle solved! Well done!', 'success');
        setTimeout(() => {
          loadLichessPuzzle(); // Load next puzzle
        }, 3000);
      } else {
        document.getElementById("status").innerText = "Good move! Continue...";
        showToast('Correct move!', 'success');
      }
    } else {
      // Wrong move
      document.getElementById("status").innerText = "Not the best move. Try again!";
      showToast('Wrong move. Try again!', 'error');
      return 'snapback';
    }

    return;
  }

  // Helper function for puzzle moves with promotion
  function makePuzzleMoveWithPromotion(from, to, promotion) {
    const move = game.move({ from, to, promotion });
    if (move) {
      // Check if move is part of the solution
      const moveSAN = move.san;
      const expectedMove = puzzleSolution[currentSolutionIndex];

      if (expectedMove && (moveSAN === expectedMove || moveSAN + '+' === expectedMove || moveSAN + '#' === expectedMove)) {
        currentSolutionIndex++;

        // Update move history
        updateMoveHistory(moveSAN, game.fen);

        // Play sound
        playSound('move');

        board.position(game.fen);

        // Check if puzzle is solved
        if (currentSolutionIndex >= puzzleSolution.length) {
          document.getElementById("status").innerText = "Puzzle solved! 🎉";
          showToast('Puzzle solved! Well done!', 'success');
          setTimeout(() => {
            loadLichessPuzzle(); // Load next puzzle
          }, 3000);
        } else {
          document.getElementById("status").innerText = "Good move! Continue...";
          showToast('Correct move!', 'success');
        }
      } else {
        // Wrong move
        document.getElementById("status").innerText = "Not the best move. Try again!";
        showToast('Wrong move. Try again!', 'error');
        return 'snapback';
      }
    }
  }

  function showPuzzleHint() {
    if (!puzzleSolution || puzzleSolution.length === 0) {
      showSweetAlert('Hint', 'No hint available for this puzzle.', 'info');
      return;
    }

    const nextMove = puzzleSolution[currentSolutionIndex];
    if (nextMove) {
      showSweetAlert('Hint', `Try: ${nextMove}`, 'info');
    } else {
      showSweetAlert('Hint', 'You\'ve completed all the moves!', 'success');
    }
  }



  // Opening explorer
  function exploreOpening() {
    if (!game) return;

    const moves = game.history();
    const openingName = getOpeningName(moves);

    document.getElementById('opening-stats').innerHTML = `
      <h5>Current Opening: ${openingName}</h5>
      <p>Moves played: ${moves.join(', ')}</p>
      <p>This opening is played in approximately 15% of games at this level.</p>
    `;

    document.getElementById('opening-explorer').style.display = 'block';
    showToast('Opening analyzed!', 'info');
  }

  function getOpeningName(moves) {
    // Simple opening detection - in a real app, this would be more sophisticated
    if (moves.length === 0) return "Starting Position";

    const firstMove = moves[0];
    if (firstMove === 'e4') return "King's Pawn Opening";
    if (firstMove === 'd4') return "Queen's Pawn Opening";
    if (firstMove === 'Nf3') return "Reti Opening";
    if (firstMove === 'c4') return "English Opening";

    return "Unknown Opening";
  }

  // Stockfish initialization
  function initStockfish() {
    try {
      console.log('Initializing Stockfish...');

      // Check if the stockfish script is loaded
      if (typeof Stockfish === 'undefined') {
        console.warn('Stockfish script not loaded, using fallback implementation');

        // Create a simplified Stockfish worker as fallback
      const stockfishBlob = new Blob([`
        let isReady = false;

        onmessage = function(event) {
          const command = event.data;
          console.log('Stockfish Worker received:', command);

          if (command === 'uci') {
            postMessage('uciok');
            isReady = true;
          } else if (command.startsWith('position')) {
            console.log('Position set');
          } else if (command.startsWith('go')) {
            setTimeout(() => {
              const possibleMoves = ['e2e4', 'd2d4', 'g1f3', 'b1c3'];
              const randomMove = possibleMoves[Math.floor(Math.random() * possibleMoves.length)];
              postMessage('bestmove ' + randomMove);
            }, 1000);
          }
        };

        postMessage('ready');
      `], { type: 'application/javascript' });

      const stockfishUrl = URL.createObjectURL(stockfishBlob);
      stockfish = new Worker(stockfishUrl);

        stockfish.onmessage = function(event) {
          const message = event.data;
          console.log('Stockfish fallback:', message);

          if (message === 'ready') {
            console.log('Stockfish fallback is ready');
          } else if (message.startsWith('bestmove')) {
            const move = message.split(' ')[1];
            if (move && move !== '(none)') {
              makeStockfishMove(move);
            }
          }
        };

        console.log('Stockfish fallback worker initialized');
      } else {
        // Use the actual Stockfish script
        console.log('Using actual Stockfish script');
        stockfish = new Worker('stockfish.js');

      stockfish.onmessage = function(event) {
        const message = event.data;
        console.log('Stockfish:', message);

        if (message === 'ready') {
          console.log('Stockfish is ready');
        } else if (message.startsWith('bestmove')) {
          const move = message.split(' ')[1];
          if (move && move !== '(none)') {
            makeStockfishMove(move);
          }
        }
      };

        // Initialize Stockfish
        stockfish.postMessage('uci');
      }

      console.log('Stockfish initialization completed');
    } catch (error) {
      console.error('Failed to initialize Stockfish:', error);
      showToast('Stockfish initialization failed. Using random moves instead.', 'warning');
    }
  }

  function makeStockfishMove(moveUCI) {
    console.log('Stockfish making move:', moveUCI);
    const from = moveUCI.substring(0, 2);
    const to = moveUCI.substring(2, 4);
    const promotion = moveUCI.length > 4 ? moveUCI[4] : null;

    const move = game.move({ from, to, promotion: promotion || 'q' });
    if (move) {
      console.log('Stockfish move executed:', move.san);

      // Play sound for Stockfish move
      playSound('move');

      // Add move animation
      animateMove(from, to);

      // Update move history
      updateMoveHistory(move.san, game.fen());

      board.position(game.fen());
      isPlayerTurn = true;
      document.getElementById("status").innerText = "Your turn";

      showToast(`Stockfish played ${move.san}`, 'info', 2000);

      // Check for game end
      if (game.game_over()) {
        handleGameEnd();
      }
    } else {
      console.error('Invalid Stockfish move:', moveUCI);
      // Fallback: make a random legal move
      const legalMoves = game.moves({ verbose: true });
      if (legalMoves.length > 0) {
        const randomMove = legalMoves[Math.floor(Math.random() * legalMoves.length)];
        const fallbackMove = game.move(randomMove);
        if (fallbackMove) {
          board.position(game.fen());
          isPlayerTurn = true;
          document.getElementById("status").innerText = "Your turn";
          showToast(`Stockfish played ${fallbackMove.san} (fallback)`, 'warning', 2000);
        }
      }
    }
  }

  function getStockfishMove() {
    if (!stockfish) {
      console.error('Stockfish not initialized');
      return;
    }

    const fen = game.fen();
    const difficulty = selectedDifficulty || 5;

    console.log(`Getting Stockfish move for difficulty ${difficulty}`);

    // Send UCI commands to Stockfish
    stockfish.postMessage('uci');
    stockfish.postMessage(`setoption name Skill Level value ${difficulty}`);
    stockfish.postMessage(`position fen ${fen}`);

    // Calculate move (shorter time for lower difficulties)
    const time = Math.max(500, 2000 - (difficulty * 100));
    stockfish.postMessage(`go movetime ${time}`);
  }

  function handleGameEnd() {
    clearInterval(timerInterval);

    if (game.in_checkmate()) {
      const winner = game.turn() === 'w' ? 'Black' : 'White';
      document.getElementById("status").innerText = `Checkmate! ${winner} wins!`;
    } else if (game.in_stalemate()) {
      document.getElementById("status").innerText = "Stalemate! Game is a draw.";
    } else if (game.in_draw()) {
      document.getElementById("status").innerText = "Draw!";
    }

    // Show export button and new game button
    document.getElementById("newGameBtn").style.display = "inline-block";
    document.getElementById("exportGameBtn").style.display = "inline-block";

    // Reset to mode selection after 3 seconds
    setTimeout(() => {
      resetToModeSelection();
    }, 3000);

    showToast('Game ended! Returning to menu...', 'info', 3000);
  }

  // Function to reset game state and return to mode selection
  function resetToModeSelection() {
    // Reset game state
    game = new Chess();
    gameId = null;
    isPracticeMode = false;
    selectedDifficulty = null;
    isPlayerTurn = true;
    selectedSquare = null;
    highlightedSquares = [];
    moveHistory = [];
    currentEvaluation = 0;
    whiteTime = 300;
    blackTime = 300;
    clearInterval(timerInterval);

    // Destroy current board
    if (board) {
      board.destroy();
      board = null;
    }

    // Reset board theme and classes
    const boardElement = document.getElementById("board");
    if (boardElement) {
      boardElement.classList.remove("game-active", "game-waiting", "game-ended");
    }

    // Hide game elements
    document.getElementById("board").style.display = "none";
    document.getElementById("timer").style.display = "none";
    document.getElementById("game-controls").style.display = "none";
    document.getElementById("move-history-panel").style.display = "none";
    document.getElementById("analysis").style.display = "none";
    document.getElementById("puzzles-panel").style.display = "none";

    // Show mode selection
    document.getElementById("mode-selection").style.display = "block";
    document.getElementById("practice-setup").style.display = "none";
    document.getElementById("matchmaking").style.display = "none";

    // Reset status
    document.getElementById("status").innerText = userUid ?
      "Logged in successfully. Select a time control to start playing." :
      "Select a time control to start playing.";

    showToast('Ready for new game!', 'success');
  }

  function startPracticeGame() {
    isPracticeMode = true;
    game = new Chess();
    isPlayerTurn = true;

    // Initialize board
    if (board) {
      board.destroy();
    }

    board = Chessboard('board', {
      draggable: false,
      position: game.fen(),
      onDrop: handlePracticeMove,
      pieceTheme: function(piece) {
        // Try to use local images first
        return `img/chess/${piece}.svg`;
      },
      onMouseoverSquare: function(square, piece) {
        // Show move dots for white pieces in practice mode only if no piece is selected
        if (piece && isPlayerTurn && piece[0] === 'w' && !selectedSquare) {
          showMoveDots(square);
        }
      },
      onMouseoutSquare: function(square, piece) {
        // Only clear move dots if no piece is selected
        if (!selectedSquare) {
          clearMoveDots();
        }
      },
      onClickSquare: function(square, piece) {
        // Handle piece selection for practice mode
        if (piece && isPlayerTurn && piece[0] === 'w') {
          // Clear previous selection
          if (selectedSquare) {
            const prevSquareElement = document.querySelector(`#board .square-${selectedSquare}`);
            if (prevSquareElement) {
              prevSquareElement.classList.remove('selected');
            }
          }

          // If clicking on the same piece, clear selection
          if (selectedSquare === square) {
            selectedSquare = null;
            clearMoveDots();
          } else {
            // Select new piece
            selectedSquare = square;
            clearMoveDots();
            showMoveDots(square);

            // Add visual highlight
            const squareElement = document.querySelector(`#board .square-${square}`);
            if (squareElement) {
              squareElement.classList.add('selected');
            }
          }
        } else if (selectedSquare && !piece) {
          // Try to move to empty square
          const from = selectedSquare;
          const to = square;

          // Clear selection highlight
          const fromSquareElement = document.querySelector(`#board .square-${from}`);
          if (fromSquareElement) {
            fromSquareElement.classList.remove('selected');
          }

          selectedSquare = null;
          clearMoveDots();
          handlePracticeMove(from, to);
        } else if (selectedSquare && piece) {
          // Try to capture enemy piece or move to occupied square
          const from = selectedSquare;
          const to = square;

          // Clear selection highlight
          const fromSquareElement = document.querySelector(`#board .square-${from}`);
          if (fromSquareElement) {
            fromSquareElement.classList.remove('selected');
          }

          selectedSquare = null;
          clearMoveDots();
          handlePracticeMove(from, to);
        }
      },
      onDragStart: function(source, piece, position, orientation) {
        // Only allow dragging white pieces in practice mode
        return isPlayerTurn && piece[0] === 'w';
      },
      onMoveEnd: function() {
        clearMoveDots();
      }
    });

    // Hide mode selection and show game
    document.getElementById("mode-selection").style.display = "none";
    document.getElementById("practice-setup").style.display = "none";
    document.getElementById("matchmaking").style.display = "none";

    // Show game elements
    document.getElementById("board").style.display = "block";
    document.getElementById("timer").style.display = "none"; // No timer for practice
    document.getElementById("analysis").style.display = "block";
    document.getElementById("game-controls").style.display = "block";
    document.getElementById("newGameBtn").style.display = "none";
    document.getElementById("resignBtn").style.display = "inline-block";
    document.getElementById("drawBtn").style.display = "inline-block";

    // Show game panels
    document.getElementById("move-history-panel").style.display = "block";
    document.getElementById("analysis").style.display = "block";

    document.getElementById("status").innerText = "Your turn - White vs Stockfish";



    // Initialize Stockfish if not already done
    if (!stockfish) {
      console.log('Initializing Stockfish for practice mode...');
      initStockfish();
    } else {
      console.log('Stockfish already initialized');
    }
  }

  function handlePracticeMove(source, target) {
    if (!isPlayerTurn || game.game_over()) return 'snapback';

    // Check if this is a pawn promotion
    const piece = game.get(source);
    const isPromotion = piece && piece.type === 'p' && ((piece.color === 'w' && target[1] === '8') || (piece.color === 'b' && target[1] === '1'));

    if (isPromotion) {
      // Show promotion popup
      showPromotionPopup(source, target, 'practice');
      return 'snapback'; // Don't make the move yet, wait for promotion choice
    }

    const move = game.move({ from: source, to: target, promotion: 'q' });
    if (move === null) return 'snapback';

    // Play sound effect
    if (move.captured) {
      playSound('capture');
    } else {
      playSound('move');
    }

    // Check for check
    if (game.in_check()) {
      playSound('check');
      showToast('Check!', 'warning');
    }

    // Add move animation
    animateMove(source, target);

    // Update move history
    updateMoveHistory(move.san, game.fen());

    board.position(game.fen());
    isPlayerTurn = false;
    document.getElementById("status").innerText = "Stockfish is thinking...";
    document.getElementById("board").classList.add("game-active");

    // Check for game end
    if (game.game_over()) {
      handleGameEnd();
      return;
    }

    // Let Stockfish make its move after a short delay
    setTimeout(() => {
      if (stockfish) {
      getStockfishMove();
      } else {
        console.error('Stockfish not available, making random move instead');
        // Fallback to random move
        const legalMoves = game.moves({ verbose: true });
        if (legalMoves.length > 0) {
          const randomMove = legalMoves[Math.floor(Math.random() * legalMoves.length)];
                      const move = game.move({
              from: randomMove.from,
              to: randomMove.to,
              promotion: randomMove.promotion || 'q'
            });
          if (move) {
            board.position(game.fen());
            isPlayerTurn = true;
            document.getElementById("status").innerText = "Your turn";
            showToast(`Stockfish played ${move.san} (random)`, 'info', 2000);
            updateMoveHistory(move.san, game.fen());
          }
        }
      }
    }, 1000);

    return;
  }
  
  // Form toggle functionality
  document.getElementById("showLoginBtn").onclick = () => {
    document.getElementById("loginForm").style.display = "block";
    document.getElementById("registerForm").style.display = "none";
    document.getElementById("showLoginBtn").classList.add("active");
    document.getElementById("showRegisterBtn").classList.remove("active");
  };

  document.getElementById("showRegisterBtn").onclick = () => {
    document.getElementById("loginForm").style.display = "none";
    document.getElementById("registerForm").style.display = "block";
    document.getElementById("showRegisterBtn").classList.add("active");
    document.getElementById("showLoginBtn").classList.remove("active");
  };

  // Mode selection
  document.getElementById("practiceModeBtn").onclick = () => {
    isPracticeMode = true;
    document.getElementById("practiceModeBtn").classList.add("active");
    document.getElementById("multiplayerModeBtn").classList.remove("active");
    document.getElementById("puzzlesModeBtn").classList.remove("active");
    document.getElementById("practice-setup").style.display = "block";
    document.getElementById("matchmaking").style.display = "none";
    document.getElementById("puzzles-panel").style.display = "none";
  };

  document.getElementById("multiplayerModeBtn").onclick = () => {
    isPracticeMode = false;
    document.getElementById("multiplayerModeBtn").classList.add("active");
    document.getElementById("practiceModeBtn").classList.remove("active");
    document.getElementById("puzzlesModeBtn").classList.remove("active");
    document.getElementById("matchmaking").style.display = "block";
    document.getElementById("practice-setup").style.display = "none";
    document.getElementById("puzzles-panel").style.display = "none";

    // Refresh ratings display when showing matchmaking
    if (userUid) {
      displayUserRatings();
    }
  };

  document.getElementById("puzzlesModeBtn").onclick = () => {
    isPracticeMode = false;
    document.getElementById("puzzlesModeBtn").classList.add("active");
    document.getElementById("practiceModeBtn").classList.remove("active");
    document.getElementById("multiplayerModeBtn").classList.remove("active");
    document.getElementById("practice-setup").style.display = "none";
    document.getElementById("matchmaking").style.display = "none";
    document.getElementById("puzzles-panel").style.display = "block";
    loadLichessPuzzle();
  };

  // Difficulty selection
  document.querySelectorAll('.difficulty-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.difficulty-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      selectedDifficulty = parseInt(btn.dataset.level);
      document.getElementById('startPracticeBtn').style.display = 'block';
    });
  });

  // Start practice game
  document.getElementById("startPracticeBtn").onclick = () => {
    startPracticeGame();
  };

  // Game controls
  document.getElementById("newGameBtn").onclick = () => {
    // Reset to mode selection
    isPracticeMode = false;
    gameId = null;
    if (board) {
      board.destroy();
      board = null;
    }

    // Reset board theme and classes
    const boardElement = document.getElementById("board");
    boardElement.classList.remove("game-active", "game-waiting", "game-ended", "board-classic", "board-blue", "board-green");

    document.getElementById("mode-selection").style.display = "block";
    document.getElementById("practice-setup").style.display = "none";
    document.getElementById("matchmaking").style.display = "none";
    document.getElementById("board").style.display = "none";
    document.getElementById("timer").style.display = "none";
    document.getElementById("game-controls").style.display = "none";
    document.getElementById("status").innerText = "";
  };

  document.getElementById("resignBtn").onclick = () => {
    if (isPracticeMode) {
      document.getElementById("status").innerText = "You resigned! Stockfish wins!";
      document.getElementById("newGameBtn").style.display = "inline-block";
      document.getElementById("resignBtn").style.display = "none";
      document.getElementById("drawBtn").style.display = "none";
      document.getElementById("board").classList.add("game-ended");
      showToast('You resigned!', 'error');
    } else {
      // Handle multiplayer resignation
      socket.emit("resign", { gameId });
      showToast('Resignation sent!', 'info');
    }
  };

  document.getElementById("drawBtn").onclick = () => {
    if (isPracticeMode) {
      // In practice mode, offer draw to computer (always accepted for demo)
      document.getElementById("status").innerText = "Draw offered and accepted!";
      document.getElementById("newGameBtn").style.display = "inline-block";
      document.getElementById("resignBtn").style.display = "none";
      document.getElementById("drawBtn").style.display = "none";
      document.getElementById("board").classList.add("game-ended");
      showToast('Draw accepted!', 'success');
    } else {
      // Handle multiplayer draw offer
      socket.emit("offerDraw", { gameId });
      document.getElementById("status").innerText = "Draw offer sent to opponent...";
      showToast('Draw offer sent to opponent!', 'info');
    }
  };

  // Event handlers
  document.getElementById("exportGameBtn").onclick = exportPGN;
  document.getElementById("loadPuzzleBtn").onclick = () => {
    loadLichessPuzzle();
  };
  document.getElementById("hintBtn").onclick = () => {
    if (isPracticeMode) {
      showPuzzleHint();
    } else {
      // For practice mode, show hint from current puzzle
      showPuzzleHint();
    }
  };
  document.getElementById("exploreBtn").onclick = exploreOpening;

  // Logout functionality
  document.getElementById("logoutBtn").onclick = async () => {
    try {
      await auth.signOut();
      userUid = null;

      // Reset game state
      resetToModeSelection();

      // Hide game section and show auth
      document.getElementById("game").style.display = "none";
      document.getElementById("auth").style.display = "block";

      showToast('Logged out successfully!', 'info');
    } catch (error) {
      console.error('Logout error:', error);
      showToast('Error logging out', 'error');
    }
  };

  // Settings handlers

  document.getElementById("soundEnabled").onchange = (e) => {
    soundEnabled = e.target.checked;
    showToast(soundEnabled ? 'Sound enabled!' : 'Sound disabled!', 'info');
  };

  // Register
  document.getElementById("registerBtn").onclick = async () => {
    const username = document.getElementById("registerUsername").value;
    const email = document.getElementById("registerEmail").value;
    const password = document.getElementById("registerPassword").value;

    if (!username || !email || !password) {
      alert("Please fill in all fields");
      return;
    }

    if (password.length < 6) {
      alert("Password must be at least 6 characters long");
      return;
    }

    try {
      const userCredential = await auth.createUserWithEmailAndPassword(email, password);
      const user = userCredential.user;

      // Store username in database
      await db.ref('users/' + user.uid).set({
        username: username,
        email: email,
        createdAt: new Date().toISOString(),
        rating: 1200 // Default rating
      });

      alert("Registered successfully! Please log in.");
      // Clear form
      document.getElementById("registerUsername").value = "";
      document.getElementById("registerEmail").value = "";
      document.getElementById("registerPassword").value = "";
    } catch(err) {
      console.error('Registration error:', err);
      if (err.code === 'auth/email-already-in-use') {
        alert("This email is already registered. Please use a different email or try logging in.");
      } else if (err.code === 'auth/weak-password') {
        alert("Password is too weak. Please choose a stronger password.");
      } else if (err.code === 'auth/invalid-email') {
        alert("Invalid email format. Please enter a valid email address.");
      } else {
        alert("Registration failed: " + err.message);
      }
    }
  };

  // Login
  document.getElementById("loginBtn").onclick = async () => {
    const email = document.getElementById("loginEmail").value;
    const password = document.getElementById("loginPassword").value;

    if (!email || !password) {
      alert("Please fill in all fields");
      return;
    }

    try {
      const userCredential = await auth.signInWithEmailAndPassword(email, password);
      userUid = userCredential.user.uid;
      console.log('Logged in user:', userUid);
      document.getElementById("auth").style.display = "none";
      document.getElementById("game").style.display = "block";
      document.getElementById("logoutBtn").style.display = "inline-block";
      document.getElementById("user-profile").style.display = "block";
      document.getElementById("status").innerText = "Logged in successfully. Select a time control to start playing.";

      // Fetch and display user ratings
      fetchUserRatings();

      // Clear form
      document.getElementById("loginEmail").value = "";
      document.getElementById("loginPassword").value = "";
    } catch(err) {
      console.error('Login error:', err);
      if (err.code === 'auth/user-not-found') {
        alert("No account found with this email. Please register first.");
      } else if (err.code === 'auth/wrong-password') {
        alert("Incorrect password. Please try again.");
      } else if (err.code === 'auth/invalid-email') {
        alert("Invalid email format. Please enter a valid email address.");
      } else if (err.code === 'auth/user-disabled') {
        alert("This account has been disabled. Please contact support.");
      } else {
        alert("Login failed: " + err.message);
      }
    }
  };

  // Time control selection
  document.querySelectorAll('.time-control-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      // Remove selected class from all buttons
      document.querySelectorAll('.time-control-btn').forEach(b => b.classList.remove('selected'));
      // Add selected class to clicked button
      btn.classList.add('selected');
      // Store selected time control
      selectedTimeControl = btn.dataset.time;
      // Show join queue button
      document.getElementById('joinQueueBtn').style.display = 'block';
    });
  });
  
  // Join auto-match
  document.getElementById("joinQueueBtn").onclick = () => {
    if (!selectedTimeControl) {
      alert("Please select a time control first");
      return;
    }

    if (!socket.connected) {
      alert("Not connected to server. Please refresh the page and try again.");
      return;
    }

    console.log(`Joining queue with UID: ${userUid}, Time Control: ${selectedTimeControl}`);
    socket.emit("joinQueue", {
      uid: userUid,
      timeControl: selectedTimeControl
    });
    document.getElementById("status").innerText = "Searching for opponent...";
    document.getElementById("matchmaking").style.display = "none";
  };

  // Socket events
  socket.on("waiting", msg => {
    console.log('Waiting status:', msg);
    document.getElementById("status").innerText = msg;
  });

  socket.on("error", msg => {
    console.error('Server error:', msg);
    document.getElementById("status").innerText = "Error: " + msg;
    // Show matchmaking again on error
    document.getElementById("matchmaking").style.display = "block";
  });

  socket.on("startGame", data => {
    console.log('Game started:', data);
    gameId = data.gameId;
    gamePlayers = data.players; // Store players for rating updates
    isPracticeMode = false; // Ensure we're in multiplayer mode
    game.reset();

    // Determine player color and board orientation
    isWhite = data.players[0] === userUid;
    const orientation = isWhite ? 'white' : 'black';

    // Set time based on time control
    const [initialTime, increment] = selectedTimeControl.split('+').map(Number);
    whiteTime = initialTime * 60; // Convert minutes to seconds
    blackTime = initialTime * 60;

    startTimer();

    // Initialize or update chess board
    if (board) {
      board.destroy();
    }

    board = Chessboard('board', {
      draggable: false,
      position: game.fen(),
      orientation: orientation,
      onDrop: handleMove,
      pieceTheme: function(piece) {
        // Try to use local images first
        return `img/chess/${piece}.svg`;
      },
      onMouseoverSquare: function(square, piece) {
        // Show move dots when hovering over pieces only if no piece is selected
        const canHoverPiece = piece && isPlayerTurn && !selectedSquare && (
          (isPracticeMode && piece[0] === 'w') ||
          (!isPracticeMode && ((isWhite && piece[0] === 'w') || (!isWhite && piece[0] === 'b')))
        );

        if (canHoverPiece) {
          showMoveDots(square);
        }
      },
      onMouseoutSquare: function(square, piece) {
        // Only clear move dots if no piece is selected
        if (!selectedSquare) {
          clearMoveDots();
        }
      },
      onClickSquare: function(square, piece) {
        // Handle piece selection for multiplayer
        const canSelectPiece = piece && isPlayerTurn && (
          (isPracticeMode && piece[0] === 'w') ||
          (!isPracticeMode && ((isWhite && piece[0] === 'w') || (!isWhite && piece[0] === 'b')))
        );

        if (canSelectPiece) {
          // Clear previous selection
          if (selectedSquare) {
            const prevSquareElement = document.querySelector(`#board .square-${selectedSquare}`);
            if (prevSquareElement) {
              prevSquareElement.classList.remove('selected');
            }
          }

          // If clicking on the same piece, clear selection
          if (selectedSquare === square) {
            selectedSquare = null;
            clearMoveDots();
          } else {
            // Select new piece
            selectedSquare = square;
            clearMoveDots();
            showMoveDots(square);

            // Add visual highlight
            const squareElement = document.querySelector(`#board .square-${square}`);
            if (squareElement) {
              squareElement.classList.add('selected');
            }
          }
        } else if (selectedSquare && !piece) {
          // Try to move to empty square
          const from = selectedSquare;
          const to = square;

          // Clear selection highlight
          const fromSquareElement = document.querySelector(`#board .square-${from}`);
          if (fromSquareElement) {
            fromSquareElement.classList.remove('selected');
          }

          selectedSquare = null;
          clearMoveDots();
          handleMove(from, to);
        } else if (selectedSquare && piece) {
          // Try to capture enemy piece or move to occupied square
          const from = selectedSquare;
          const to = square;

          // Clear selection highlight
          const fromSquareElement = document.querySelector(`#board .square-${from}`);
          if (fromSquareElement) {
            fromSquareElement.classList.remove('selected');
          }

          selectedSquare = null;
          clearMoveDots();
          handleMove(from, to);
        }
      },
      onDragStart: function(source, piece, position, orientation) {
        // Only allow dragging if it's the player's turn and the piece belongs to them
        if (!isPlayerTurn) return false;

        if (isPracticeMode) {
          // In practice mode, player plays white
          return piece[0] === 'w';
        } else {
          // In multiplayer, this would need to be determined by game state
          return true;
        }
      },
      onMoveEnd: function() {
        // Clear move dots when piece is dropped
        clearMoveDots();
      }
    });

    // Hide mode selection and show game
    document.getElementById("mode-selection").style.display = "none";
    document.getElementById("practice-setup").style.display = "none";
    document.getElementById("matchmaking").style.display = "none";

    // Make sure all game elements are visible
    document.getElementById("board").style.display = "block";
    document.getElementById("timer").style.display = "block";
    document.getElementById("analysis").style.display = "block";
    document.getElementById("game-controls").style.display = "block";
    document.getElementById("resignBtn").style.display = "inline-block";
    document.getElementById("drawBtn").style.display = "inline-block";
    document.getElementById("newGameBtn").style.display = "none";

    // Show game panels
    document.getElementById("move-history-panel").style.display = "block";



    const playerColor = isWhite ? 'White' : 'Black';
    const opponentColor = isWhite ? 'Black' : 'White';
    document.getElementById("status").innerText = `Game started! You are playing as ${playerColor} against ${opponentColor}`;
    document.getElementById("board").classList.add("game-active");
  });
  
  socket.on("moveMade", ({ fen }) => { game.load(fen); board.position(fen); });

  socket.on("gameOver", ({ winner, loser, isDraw, reason, winnerRating, loserRating, player1Rating, player2Rating }) => {
    if (isDraw) {
      document.getElementById("status").innerText = `Game ended in ${reason}! It's a draw.`;
      document.getElementById("newGameBtn").style.display = "inline-block";
      document.getElementById("exportGameBtn").style.display = "inline-block";
      document.getElementById("resignBtn").style.display = "none";
      document.getElementById("drawBtn").style.display = "none";
      document.getElementById("board").classList.add("game-ended");

      // Show rating changes for draw
      const currentPlayerRating = userUid === gamePlayers[0] ? player1Rating : player2Rating;
      showToast(`Draw! Your new rating: ${currentPlayerRating}`, 'info');
    } else {
      const isWinner = winner === userUid;
      const opponentUid = gamePlayers.find(p => p !== userUid);

      if (isWinner) {
        document.getElementById("status").innerText = `Checkmate! You win!`;
        showToast(`You win! New rating: ${winnerRating}`, 'success');
      } else {
        document.getElementById("status").innerText = `Checkmate! You lose!`;
        showToast(`You lose! New rating: ${loserRating}`, 'error');
      }

      document.getElementById("newGameBtn").style.display = "inline-block";
      document.getElementById("exportGameBtn").style.display = "inline-block";
      document.getElementById("resignBtn").style.display = "none";
      document.getElementById("drawBtn").style.display = "none";
      document.getElementById("board").classList.add("game-ended");
    }

    // Clear timers and update UI
    clearInterval(timerInterval);
  });
  
  socket.on("drawOffered", ({ gameId: offeredGameId }) => {
    if (offeredGameId === gameId) {
      Swal.fire({
        title: 'Draw Offer',
        text: 'Your opponent has offered a draw. Do you accept?',
        icon: 'question',
        background: 'rgba(30, 41, 59, 0.95)',
        color: '#e2e8f0',
        backdrop: 'rgba(0, 0, 0, 0.7)',
        showCancelButton: true,
        confirmButtonText: 'Accept Draw',
        cancelButtonText: 'Decline',
        confirmButtonColor: '#10b981',
        cancelButtonColor: '#ef4444',
        customClass: {
          popup: 'dark-popup'
        }
      }).then((result) => {
        if (result.isConfirmed) {
        socket.emit("acceptDraw", { gameId });
        document.getElementById("status").innerText = "Draw accepted!";
        document.getElementById("newGameBtn").style.display = "inline-block";
        document.getElementById("resignBtn").style.display = "none";
        document.getElementById("drawBtn").style.display = "none";
        document.getElementById("board").classList.add("game-ended");
          showToast('Draw accepted!', 'success');
      } else {
        socket.emit("declineDraw", { gameId });
        document.getElementById("status").innerText = "Draw offer declined. Game continues.";
          showToast('Draw declined', 'info');
      }
      });
    }
  });

  socket.on("drawAccepted", ({ gameId: acceptedGameId }) => {
    if (acceptedGameId === gameId) {
      // Server handles draw rating updates automatically
      document.getElementById("status").innerText = "Draw accepted by opponent!";
      document.getElementById("newGameBtn").style.display = "inline-block";
      document.getElementById("exportGameBtn").style.display = "inline-block";
      document.getElementById("resignBtn").style.display = "none";
      document.getElementById("drawBtn").style.display = "none";
      document.getElementById("board").classList.add("game-ended");

      // Game ended - stay on current game state
    }
  });

  socket.on("drawDeclined", ({ gameId: declinedGameId, declinedBy }) => {
    if (declinedGameId === gameId) {
      document.getElementById("status").innerText = "Draw offer was declined. Game continues.";
      showToast(`Draw offer declined by opponent`, 'warning');
    }
  });

  socket.on("playerResigned", ({ gameId: resignedGameId, winner }) => {
    if (resignedGameId === gameId) {
      const isWinner = winner === userUid;
      // Server handles resignation rating updates automatically
      document.getElementById("status").innerText = isWinner ? "Opponent resigned! You win!" : "You resigned!";
      document.getElementById("newGameBtn").style.display = "inline-block";
      document.getElementById("exportGameBtn").style.display = "inline-block";
      document.getElementById("resignBtn").style.display = "none";
      document.getElementById("drawBtn").style.display = "none";
      document.getElementById("board").classList.add("game-ended");
      showToast(isWinner ? 'Opponent resigned! You win!' : 'You resigned!', isWinner ? 'success' : 'error');

      // Game ended - stay on current game state
    }
  });


  

  
  function handleMove(source,target){
    if (isPracticeMode) {
      // Practice mode uses handlePracticeMove instead
      return handlePracticeMove(source, target);
    }

    // Check if this is a pawn promotion
    const piece = game.get(source);
    const isPromotion = piece && piece.type === 'p' && ((piece.color === 'w' && target[1] === '8') || (piece.color === 'b' && target[1] === '1'));

    if (isPromotion) {
      // Show promotion popup
      showPromotionPopup(source, target, 'multiplayer');
      return 'snapback'; // Don't make the move yet, wait for promotion choice
    }

    const move = game.move({ from: source, to: target, promotion:'q' });
    if(move===null) return 'snapback';

    // Play sound effect
    if (move.captured) {
      playSound('capture');
    } else {
      playSound('move');
    }

    // Check for check
    if (game.in_check()) {
      playSound('check');
      showToast('Check!', 'warning');
    }

    // Add move animation
    animateMove(source, target);

    // Update move history
    updateMoveHistory(move.san, game.fen());

    socket.emit("move",{ gameId, from:source, to:target });

    // Check for game end after a delay to allow the opponent to receive the move
    setTimeout(() => {
      if (game.game_over()) {
        let winner = null;
        let loser = null;

        if (game.in_checkmate()) {
          // The player who just moved delivered checkmate
          winner = userUid;
          // Note: In a real implementation, we'd need to track opponent UID
          // For now, we'll just end the game locally
          document.getElementById("status").innerText = "Checkmate! You win!";
          clearInterval(timerInterval);
          document.getElementById("newGameBtn").style.display = "inline-block";
          document.getElementById("exportGameBtn").style.display = "inline-block";
          document.getElementById("board").classList.add("game-ended");
          showToast('Checkmate! You win!', 'success');
        } else if (game.in_stalemate()) {
          document.getElementById("status").innerText = "Stalemate! Game is a draw.";
          clearInterval(timerInterval);
          document.getElementById("newGameBtn").style.display = "inline-block";
          document.getElementById("exportGameBtn").style.display = "inline-block";
          document.getElementById("board").classList.add("game-ended");
          showToast('Stalemate! Draw.', 'info');
        } else if (game.in_draw()) {
          document.getElementById("status").innerText = "Draw!";
          clearInterval(timerInterval);
          document.getElementById("newGameBtn").style.display = "inline-block";
          document.getElementById("exportGameBtn").style.display = "inline-block";
          document.getElementById("board").classList.add("game-ended");
          showToast('Draw by repetition or insufficient material!', 'info');
        }

        // Game ended - no refresh needed
      }
    }, 100);
  }
  