/**
 * Optional scheduled severe-weather check.
 *
 * Iterates saved farms with a location, fetches live weather and alerts the owner once
 * per day per farm when severe conditions are detected. A daily marker is stored in the
 * weather cache table so repeated ticks do not spam users.
 *
 * Requires a long-running process (Render/Railway/VPS). Disabled by default outside
 * production; set ENABLE_WEATHER_SCHEDULER=true to enable.
 */
const crypto = require("crypto");
const cron = require("node-cron");
const { config } = require("../config");

function createWeatherScheduler({ db, weatherService, alertService, cronImpl = cron }) {
  let task = null;

  async function checkFarm(farm, user) {
    if (farm.latitude === null || farm.longitude === null || !farm.alerts_enabled) return;
    if (!weatherService.isConfigured()) return;

    const current = await weatherService.getCurrent(farm.latitude, farm.longitude);
    if (!current.isSevere) return;

    const day = new Date().toISOString().slice(0, 10);
    const marker = `alert:${farm.id}:${day}`;
    const already = db.prepare("SELECT cache_key FROM weather_cache WHERE cache_key = ?").get(marker);
    if (already) return;

    await alertService.sendSevereWeatherAlert({ farm, user, weather: current });
    db.prepare(
      `INSERT INTO weather_cache (cache_key, payload, fetched_at, expires_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(cache_key) DO NOTHING`
    ).run(
      marker,
      JSON.stringify({ farmId: farm.id, date: day, description: current.condition.description }),
      Date.now(),
      Date.now() + 24 * 60 * 60 * 1000
    );
    console.log(`[weather-scheduler] Severe weather alert sent for farm ${farm.id}`);
  }

  async function runOnce() {
    const farms = db
      .prepare(
        `SELECT f.*, u.email AS user_email, u.phone AS user_phone, u.name AS user_name
         FROM farms f JOIN users u ON u.id = f.user_id
         WHERE f.latitude IS NOT NULL AND f.longitude IS NOT NULL AND f.alerts_enabled = 1`
      )
      .all();

    for (const farm of farms) {
      try {
        await checkFarm(farm, {
          id: farm.user_id,
          email: farm.user_email,
          phone: farm.user_phone,
          name: farm.user_name,
        });
      } catch (err) {
        console.error(`[weather-scheduler] farm ${farm.id} check failed: ${err.message}`);
      }
    }
    return farms.length;
  }

  function start() {
    if (task) return task;
    task = cronImpl.schedule(config.scheduler.cron, () => {
      runOnce().catch((err) => console.error("[weather-scheduler] run failed:", err.message));
    });
    console.log(`[weather-scheduler] scheduled "${config.scheduler.cron}"`);
    return task;
  }

  function stop() {
    if (task) {
      task.stop();
      task = null;
    }
  }

  return { start, stop, runOnce, checkFarm };
}

module.exports = { createWeatherScheduler };
