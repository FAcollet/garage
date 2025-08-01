
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

let db;

let modalWindow = null;

function openDetailsModal(parentWindow, htmlContent, title = 'Details') {
    if (modalWindow) {
        modalWindow.focus();
        return;
    }

    modalWindow = new BrowserWindow({
        parent: parentWindow,
        modal: true,
        show: false,
        width: 400,
        height: 300,
        webPreferences: {
            nodeIntegration: true, // enable communication for modal.html
            contextIsolation: false,
        }
    });

    modalWindow.loadFile('detailsModal.html');

    modalWindow.once('ready-to-show', () => {
        modalWindow.show();
        modalWindow.webContents.send('show-details', htmlContent, title);
    });

    modalWindow.on('closed', () => {
        modalWindow = null;
    });
}

function populateIfEmpty() {
    // Check Client table
    db.get('SELECT COUNT(*) AS count FROM Client', (err, row) => {
        if (err) {
            console.error('Error checking Client table:', err);
            return;
        }
        if (row.count === 0) {
            // Insert dummy Clients
            const clients = [
                { name: 'John Doe', phone: '123-456-7890' },
                { name: 'Jane Smith', phone: '987-654-3210' },
            ];
            clients.forEach(({ name, phone }) => {
                db.run('INSERT INTO Client (name, phone) VALUES (?, ?)', [name, phone], err => {
                    if (err) console.error('Error inserting client:', err);
                });
            });
        }
    });

    // Check Parts table
    db.get('SELECT COUNT(*) AS count FROM Parts', (err, row) => {
        if (err) {
            console.error('Error checking Parts table:', err);
            return;
        }
        if (row.count === 0) {
            // Insert dummy Parts
            const parts = [
                { name: 'Screen', price: 50.0, off_app_code: 'SCR001' },
                { name: 'Battery', price: 30.0, off_app_code: 'BAT002' },
                { name: 'Motherboard', price: 150.0, off_app_code: 'MB003' },
            ];
            parts.forEach(({ name, price, off_app_code }) => {
                db.run('INSERT INTO Parts (name, price, off_app_code) VALUES (?, ?, ?)', [name, price, off_app_code], err => {
                    if (err) console.error('Error inserting part:', err);
                });
            });
        }
    });

    // Check Machine table
    db.get('SELECT COUNT(*) AS count FROM Machine', (err, row) => {
        if (err) {
            console.error('Error checking Machine table:', err);
            return;
        }
        if (row.count === 0) {
            // Insert dummy Machines
            // Here parts is a JSON string of part IDs, e.g., parts used [1, 2]
            const machines = [
                { model: 'Dell XPS 13', client_id: 1, status: 'in service', final_price: 0, parts: JSON.stringify([1, 2]) },
                { model: 'MacBook Pro', client_id: 2, status: 'completed', final_price: 200, parts: JSON.stringify([3]) },
            ];
            machines.forEach(({ model, client_id, status, final_price, parts }) => {
                db.run(
                    'INSERT INTO Machine (model, client_id, status, final_price, parts) VALUES (?, ?, ?, ?, ?)',
                    [model, client_id, status, final_price, parts],
                    err => {
                        if (err) console.error('Error inserting machine:', err);
                    }
                );
            });
        }
    });
}


function createWindow() {
    const mainWindow = new BrowserWindow({
        width: 900,
        height: 700,
        show: false, // Start hidden for smooth UX
        icon: path.join(__dirname, 'assets', 'icon.ico'), // Windows icon (make sure this file exists)
        autoHideMenuBar: false,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'), // preload enables context isolation securely
            contextIsolation: true,
            nodeIntegration: false,
        }
    });

    mainWindow.loadFile('index.html');

    // Show window only when ready to avoid flicker
    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
        mainWindow.focus();
    });
}

app.whenReady().then(() => {
    // Open (or create) the SQLite database file
    const dbPath = path.join(app.getPath('userData'), 'app_database.db');
    db = new sqlite3.Database(dbPath, (err) => {
        if (err) {
            console.error('Error opening database', err);
            return;
        }
        console.log('Connected to SQLite database at', dbPath);

        // Create tables
        db.serialize(() => {
            db.run(`CREATE TABLE IF NOT EXISTS Client (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT
      )`);

            db.run(`CREATE TABLE IF NOT EXISTS Parts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        price REAL NOT NULL,
        off_app_code TEXT
      )`);

            db.run(`CREATE TABLE IF NOT EXISTS Machine (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        model TEXT NOT NULL,
        client_id INTEGER NOT NULL,
        status TEXT CHECK(status IN ('in service', 'completed', 'picked up')) NOT NULL DEFAULT 'in service',
        final_price REAL DEFAULT 0,
        parts TEXT,
        notes TEXT,
        FOREIGN KEY (client_id) REFERENCES Client(id)
      )`);
        });

        populateIfEmpty();
    });

    createWindow();
});

// IPC handler: fetch machines joined with client info
ipcMain.handle('db-get-machines', async () => {
    return new Promise((resolve, reject) => {
        const query = `
      SELECT 
        Machine.id, Machine.model, Machine.client_id, Machine.status, Machine.final_price, Machine.parts, Machine.notes,
        Client.name as client_name, Client.phone as client_phone
      FROM Machine
      LEFT JOIN Client ON Machine.client_id = Client.id
    `;
        db.all(query, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
});


ipcMain.handle('db-get-clients', async () => {
    return new Promise((resolve, reject) => {
        db.all('SELECT id, name FROM Client', (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
});

ipcMain.handle('db-get-parts', async () => {
    return new Promise((resolve, reject) => {
        db.all('SELECT * FROM Parts', (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
});

ipcMain.handle('db-add-part', async (event, part) => {
    return new Promise((resolve, reject) => {
        const { name, price, off_app_code } = part;
        if (!name) {
            reject(new Error('Part name is required'));
            return;
        }
        const priceVal = Number(price) || 0;

        db.run('INSERT INTO Parts (name, price, off_app_code) VALUES (?, ?, ?)', [name, priceVal, off_app_code || null], function (err) {
            if (err) reject(err);
            else resolve({ id: this.lastID });
        });
    });
});

ipcMain.handle('db-add-client', async (event, client) => {
    return new Promise((resolve, reject) => {
        const { name, phone } = client;
        if (!name) {
            reject(new Error('Client name is required'));
            return;
        }
        db.run('INSERT INTO Client (name, phone) VALUES (?, ?)', [name, phone || null], function (err) {
            if (err) reject(err);
            else resolve({ id: this.lastID });
        });
    });
});

ipcMain.handle('db-add-machine', async (event, machine) => {
    return new Promise((resolve, reject) => {
        const { model, client_id, status, final_price, notes } = machine;

        if (!model || !client_id || !status) {
            reject(new Error('Model, Client, and Status are required'));
            return;
        }

        // Store notes and final price properly
        const finalPriceNum = Number(final_price) || 0;

        // Remove parts storage since no parts list now
        const sql = `
      INSERT INTO Machine (model, client_id, status, final_price, notes)
      VALUES (?, ?, ?, ?, ?)
    `;

        db.run(sql, [model, client_id, status, finalPriceNum, notes || null], function (err) {
            if (err) reject(err);
            else resolve({ id: this.lastID });
        });
    });
});

ipcMain.handle('db-update-machine', async (event, machine) => {
    return new Promise((resolve, reject) => {
        const { id, model, client_id, status, final_price, notes } = machine;

        if (!id || !model || !client_id || !status) {
            reject(new Error('ID, Model, Client, and Status are required'));
            return;
        }

        const finalPriceNum = Number(final_price) || 0;

        db.run(
            `UPDATE Machine SET model = ?, client_id = ?, status = ?, final_price = ?, notes = ? WHERE id = ?`,
            [model, client_id, status, finalPriceNum, notes || null, id],
            function (err) {
                if (err) reject(err);
                else resolve({ changes: this.changes });
            }
        );
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
});