# Schess - Chess Application

A real-time chess application with matchmaking, built with Socket.IO, Firebase, and Chess.js.

## Recent Fixes Applied

### 1. Firebase Authentication Issues (400 errors)
- **Problem**: Firebase authentication was failing with 400 status codes
- **Solution**: Added comprehensive error handling for authentication
- **Changes**:
  - Better error messages for common Firebase auth errors
  - Validation for email/password format
  - Improved user feedback for registration/login failures

### 2. Matchmaking Problems
- **Problem**: Players stuck searching for opponents forever
- **Solution**: Improved matchmaking algorithm with timeout and force-matching
- **Changes**:
  - Added 5-minute timeout for players in queue
  - Force-match players after 2 seconds if 2+ players are waiting
  - Better rating-based matching (within 200 points preferred)
  - Enhanced logging for debugging

### 3. Connection Issues
- **Problem**: Socket.IO connection problems
- **Solution**: Enhanced connection handling and error recovery
- **Changes**:
  - Added reconnection logic with exponential backoff
  - Better error handling for connection failures
  - Added health check endpoint (`/health`)

### 4. Firebase Database Configuration
- **Problem**: Database URL configuration warnings
- **Solution**: Added connection status monitoring
- **Changes**:
  - Added Firebase connection status logging
  - Enhanced database operation error handling

## How to Test

1. **Start the Backend Server**:
   ```bash
   cd "/Users/silas/schess backend"
   npm install
   npm start
   ```

2. **Open Frontend**:
   - Open `/Users/silas/schess/index.html` in your browser
   - Use the "Toggle Debug" button in the top-right to see connection logs

3. **Test Authentication**:
   - Register a new account
   - Login with the account
   - Check browser console for any Firebase errors

4. **Test Matchmaking**:
   - Select a time control
   - Click "Join Auto-Match"
   - Open another browser window/tab to simulate a second player
   - Both players should be matched within 2 seconds

## Firebase Configuration Checklist

Make sure in your Firebase Console:

1. **Authentication**:
   - Go to Authentication > Sign-in method
   - Enable "Email/Password" provider

2. **Database**:
   - Go to Realtime Database
   - Make sure the database is created and rules allow read/write for authenticated users

3. **Project Settings**:
   - Verify your API key and project ID match the config in `app.js`

## Troubleshooting

### Still getting 400 errors on authentication?
- Check Firebase Console > Authentication > Sign-in method
- Ensure Email/Password is enabled
- Verify your API key is correct in `firebaseConfig`

### Players still not matching?
- Check browser console for connection errors
- Verify backend server is running on port 3000
- Check if Socket.IO connection is established
- Use the debug panel to see matchmaking logs

### Firebase Database warnings?
- Verify the database URL in both frontend and backend config
- Check Firebase Console > Realtime Database > Data tab
- Ensure database rules allow your operations

## Deployment

### Backend (Render)
1. Push backend code to GitHub
2. Connect Render to your GitHub repo
3. Set environment variables if needed
4. Deploy

### Frontend
1. Host the static files (HTML, CSS, JS) on any web server
2. Update the Socket.IO URL in `app.js` to point to your deployed backend

## Architecture

- **Frontend**: HTML/CSS/JavaScript with Chessboard.js for UI
- **Backend**: Node.js with Socket.IO for real-time communication
- **Database**: Firebase Realtime Database for user data and ratings
- **Authentication**: Firebase Authentication for user management
- **Chess Logic**: Chess.js for game state management
