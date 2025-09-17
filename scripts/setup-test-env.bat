@echo off
REM Setup script for test environment

echo 🧪 Setting up test environment for Solana Bundler...

REM Copy test configuration to .env
copy test.env .env >nul
echo ✅ Copied test configuration to .env

echo.
echo 📋 Test Keypair Information:
echo Public Key: CNXpW4N6Np81GKd6exD5kupHL1Mz7AZr5YHVvzDFh2Du
echo Private Key: 5QWjaGd5UmdisUmScozmiCcaU1x2KeUphWx9Soz1kx6RA9Hv41kZEX89hkerA3PFPZ9KGXaGH93qpBGEN7J5waoH
echo.

echo 🎯 Next Steps:
echo 1. Fund your test wallet with SOL on devnet:
echo    solana airdrop 2 CNXpW4N6Np81GKd6exD5kupHL1Mz7AZr5YHVvzDFh2Du --url devnet
echo.
echo 2. Start the bundler service:
echo    npm run dev
echo.
echo 3. Test the bundler:
echo    cd examples
echo    npx ts-node test-bundler.ts
echo.

echo ⚠️  IMPORTANT: This is a TEST keypair for devnet only!
echo    Never use this keypair on mainnet or with real funds.
echo.

pause

