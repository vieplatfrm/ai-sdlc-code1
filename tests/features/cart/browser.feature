Feature: The cart page in a browser
  The script of the page sends the stored cart and shows the answer.
  "Mug" costs 9.50 EUR with a stock of 5.

  Background:
    Given the shop sells "Mug" at 9.50 EUR with stock 5
    And the shop sells "Pan" at 20.00 EUR with stock 10
    And the stored cart has 2 "Mug"

  @REQ-04
  Scenario: The cart stays after a reload and a browser restart
    Given the browser has the stored cart and shows the cart page
    When the shopper reloads the page
    Then the page shows "Mug" with quantity 2
    When the shopper restarts the same browser and opens the cart page
    Then the page shows "Mug" with quantity 2

  @REQ-05
  Scenario: An old cart is deleted
    Given the last cart change was 30 days ago
    When the browser has the stored cart and shows the cart page
    Then the page shows the message "Your cart is empty"
    And the browser has no stored cart

  @REQ-22
  Scenario: Change a quantity without a page reload
    Given the browser has the stored cart and shows the cart page
    When the shopper enters quantity "5" for "Mug" on the page
    Then the page shows the total "47.50 EUR"
    And the page shows "Mug" with quantity 5
    And the stored cart of the browser has 5 "Mug"
    And the focus is on the message
    And the page did not reload

  @REQ-22
  Scenario: Remove the last product without a page reload
    Given the browser has the stored cart and shows the cart page
    When the shopper removes "Mug" on the page
    Then the page shows the message "Your cart is empty"
    And the page shows the total "0.00 EUR"
    And the focus is on the message
    And the page did not reload

  @REQ-21
  Scenario: Two tabs change the cart
    Given the stored cart has 1 "Pan"
    And the browser has the stored cart and shows the cart page
    And a second tab shows the cart page
    When the shopper enters quantity "3" for "Mug" on the page
    Then the second tab shows "Mug" with quantity 3
    When the shopper enters quantity "2" for "Pan" in the second tab
    Then the stored cart of the browser has 3 "Mug"
    And the stored cart of the browser has 2 "Pan"
    And the page shows "Pan" with quantity 2

  @REQ-22
  Scenario: A rejected change keeps the stored cart
    Given the browser has the stored cart and shows the cart page
    When the shopper enters quantity "6" for "Mug" on the page
    Then the page shows the message "Only 5 available"
    And the stored cart of the browser has 2 "Mug"
    And the focus is on the message

  @REQ-22
  Scenario Outline: A failed change keeps the stored cart
    Given the browser has the stored cart and shows the cart page
    And <failure>
    When the shopper enters quantity "3" for "Mug" on the page
    Then the page shows the message "Cart not changed. Try again"
    And the stored cart of the browser has 2 "Mug"
    And the axe check shows 0 WCAG 2.2 AA errors

    Examples:
      | failure                     |
      | the data source now fails   |
      | the browser has no network  |

  @REQ-05
  Scenario Outline: A tampered stored cart is cleared
    Given the stored cart of the browser is replaced by <value>
    When the shopper reloads the page
    Then the page shows the message "Your cart is empty"
    And the browser has no stored cart

    Examples:
      | value          |
      | a bad quantity |
      | 500 lines      |

  @REQ-22
  Scenario: A hostile product name does not run as a script
    Given the shop sells "<img src=x onerror=alert(1)>" at 1.00 EUR with stock 9
    And the stored cart has 1 "<img src=x onerror=alert(1)>"
    When the browser has the stored cart and shows the cart page
    Then the page shows "<img src=x onerror=alert(1)>" with quantity 1
    And no script of the name ran
