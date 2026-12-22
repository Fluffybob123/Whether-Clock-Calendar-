import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './AppShell';
import { CalendarEventsProvider } from '../features/calendar/CalendarEventsProvider';
import { CalendarPage } from '../features/calendar/CalendarPage';
import { ClockPage } from '../features/clock/ClockPage';
import { ClockToolsProvider } from '../features/clock/ClockToolsProvider';
import { CalendarLinksProvider } from '../features/links/CalendarLinksProvider';
import { TasksPage } from '../features/tasks/TasksPage';
import { TasksProvider } from '../features/tasks/TasksProvider';
import { TodayPage } from '../features/today/TodayPage';
import { FirstLaunchLocation } from '../features/weather/FirstLaunchLocation';
import { WeatherPage } from '../features/weather/WeatherPage';
import { WeatherPlacesProvider } from '../features/weather/WeatherPlacesProvider';

export function App() {
  return (
    <BrowserRouter>
      <WeatherPlacesProvider>
        <FirstLaunchLocation />
        <CalendarEventsProvider>
          <ClockToolsProvider>
            <TasksProvider>
              <CalendarLinksProvider>
                <Routes>
                  <Route element={<AppShell />}>
                    <Route index element={<Navigate to="/today" replace />} />
                    <Route path="today" element={<TodayPage />} />
                    <Route path="calendar" element={<CalendarPage />} />
                    <Route path="tasks" element={<TasksPage />} />
                    <Route path="clock" element={<ClockPage />} />
                    <Route path="weather" element={<WeatherPage />} />
                    <Route path="*" element={<Navigate to="/today" replace />} />
                  </Route>
                </Routes>
              </CalendarLinksProvider>
            </TasksProvider>
          </ClockToolsProvider>
        </CalendarEventsProvider>
      </WeatherPlacesProvider>
    </BrowserRouter>
  );
}
