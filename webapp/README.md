# Equipment Desk

A local web app for borrowing and returning computer lab equipment.

## Run on Windows

Install Node.js 24, then open PowerShell in this folder and run the following commands.

```powershell
npm ci
npm run dev
```

Open [Equipment Desk](http://127.0.0.1:5173/) in a normal browser profile. Keep using that address and profile to reopen saved records. IndexedDB holds the inventory and transaction history for that site. Clearing its site data resets the app to the five starter items on the next launch.

## Demonstrate

1. Open Inventory and check that 10 keyboards are available.
2. Open Borrow Equipment. Enter a fictional student name and ID, choose Keyboard, enter 2, and select **Record loan**.
3. Check that the new transaction is **Borrowed** and Inventory shows 8 keyboards. Close and reopen the browser at the same address to verify persistence.
4. Open Transactions and Returns, select **Return** on the original row, and confirm. Inventory shows 10 keyboards and the same transaction reads **Returned**.

`index.html` and `styles.css` define the three views. `app.js` handles navigation and interactions. `storage.js` validates and saves each loan or return and its stock change in a single IndexedDB transaction.
