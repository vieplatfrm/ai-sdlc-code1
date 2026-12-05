Feature: Show the shopping cart
  The browser posts its stored cart. The server shows it with the current
  price and stock. "Mug" costs 9.50 EUR with a stock of 5.

  Background:
    Given the shop sells "Mug" at 9.50 EUR with stock 5
    And the shop sells "Pan" at 20.00 EUR with stock 10

  @REQ-03 @REQ-12
  Scenario: The cart shows each line
    Given the stored cart has 3 "Mug"
    When the shopper opens the cart
    Then the line "Mug" shows "9.50 EUR", quantity 3 and "28.50 EUR"
    And the cart total is "28.50 EUR"
    And the answer has the stored cart in data-cart

  @REQ-10
  Scenario: An empty cart
    Given the stored cart is empty
    When the shopper opens the cart
    Then the cart message is "Your cart is empty"
    And the cart total is "0.00 EUR"

  @REQ-11 @REQ-12 @REQ-13
  Scenario: The total uses the current price
    Given the stored cart has 2 "Mug"
    And the stored cart has 1 "Pan"
    And the shopper opens the cart
    And the price of "Mug" is now 10.00 EUR
    When the shopper opens the cart
    Then the cart total is "40.00 EUR"

  @REQ-16 @REQ-17
  Scenario: The stock falls below the cart quantity
    Given the stored cart has 4 "Mug"
    And the stock of "Mug" is now 0
    When the shopper opens the cart
    Then the line "Mug" has a flag, quantity 4 and the message "Only 0 available"

  @REQ-11 @REQ-18
  Scenario: A product no longer exists
    Given the stored cart has 1 "Mug"
    And the stored cart has 1 "Pan"
    And the shop no longer sells "Mug"
    When the shopper opens the cart
    Then the removed product line shows "Product not available"
    And the cart total is "20.00 EUR"

  @REQ-20
  Scenario: The data source fails when the cart opens
    Given the stored cart has 2 "Mug"
    And the data source gives no answer
    When the shopper opens the cart
    Then the cart message is "Prices and stock are not available"
    And the cart shows no totals
    And the browser keeps its stored cart

  @REQ-05
  Scenario: An old cart is deleted
    Given the stored cart has 2 "Mug"
    And the last cart change was 30 days ago
    When the shopper opens the cart
    Then the cart message is "Your cart is empty"
    And the browser must clear its stored cart

  @REQ-03 @REQ-16
  Scenario Outline: The cart page has no accessibility errors
    Given the shop sells "Extraordinarilylongproductname" at 99999.99 EUR with stock 99
    And the stored cart has 4 "Mug"
    And the stored cart has 99 "Extraordinarilylongproductname"
    And the stock of "Mug" is now <stock>
    When a browser <width> pixels wide shows the cart
    Then the axe check shows 0 WCAG 2.2 AA errors
    And the page has no horizontal scroll

    Examples:
      | width | stock |
      | 360   | 5     |
      | 360   | 0     |
      | 1280  | 0     |

  @REQ-10
  Scenario Outline: The empty cart page has no accessibility errors
    Given the stored cart is empty
    When a browser <width> pixels wide shows the cart
    Then the axe check shows 0 WCAG 2.2 AA errors
    And the page has no horizontal scroll

    Examples:
      | width |
      | 360   |
      | 1280  |
