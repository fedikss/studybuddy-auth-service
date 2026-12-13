'use strict';

/** Демо-данные, общие для сервисов: одинаковые id у учётной записи (auth) и профиля (core). */
const PROFILES = require('./data/profiles.json');

const DEMO_PASSWORD = 'studybuddy1';
const ADMIN = { id: 'admin', email: 'admin@studybuddy.ru', password: 'admin12345', name: 'Администратор' };

module.exports = { PROFILES, DEMO_PASSWORD, ADMIN };
